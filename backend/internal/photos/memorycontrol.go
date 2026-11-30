package photos

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// MemoryControl is the helper route of PHOTOS_DRIVER=memory (E2E and development only, like PAYMENTS_DRIVER=fake): it puts the
// in-memory bucket «down» and «up» so a test can see what the app does when the storage does not answer.
type MemoryControl struct {
	store     *objectstore.MemoryStore
	responder *httpx.Responder
}

// NewMemoryControl returns the control of a memory bucket, or nil for any other store: only the memory driver has one.
func NewMemoryControl(store objectstore.Store, responder *httpx.Responder) *MemoryControl {
	mem, ok := store.(*objectstore.MemoryStore)
	if !ok {
		return nil
	}
	return &MemoryControl{store: mem, responder: responder}
}

// TestHeader makes the requests that carry it find the bucket down (and only those), so one E2E test can see the 503 without
// the tests running beside it noticing.
const TestHeader = "X-Test-Photo-Storage"

// Middleware puts the bucket down for the requests that ask for it with TestHeader: down.
func (c *MemoryControl) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(TestHeader) == "down" {
			r = r.WithContext(objectstore.WithDown(r.Context()))
		}
		next.ServeHTTP(w, r)
	})
}

// Set handles POST /photos/fake-storage/{state}: state is "down" or "up".
func (c *MemoryControl) Set(w http.ResponseWriter, r *http.Request) {
	switch chi.URLParam(r, "state") {
	case "down":
		c.store.SetDown(true)
	case "up":
		c.store.SetDown(false)
	default:
		c.responder.WriteJSONError(r.Context(), w, http.StatusNotFound, "unknown_state", "Unknown state", nil)
		return
	}
	c.responder.WriteJSON(r.Context(), w, http.StatusOK, map[string]bool{"down": c.store.IsDown()}, nil)
}
