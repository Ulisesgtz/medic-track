package photos_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

type nullRecorder struct{}

func (nullRecorder) Create(_ context.Context, _ *errorlog.Entry) error { return nil }

func TestMemoryControl_PutsTheBucketDownAndUp(t *testing.T) {
	store := objectstore.NewMemoryStore()
	ctl := photos.NewMemoryControl(store, httpx.NewResponder(nullRecorder{}))
	require.NotNil(t, ctl)
	r := chi.NewRouter()
	r.Post("/photos/fake-storage/{state}", ctl.Set)
	do := func(state string) int {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/photos/fake-storage/"+state, nil))
		return rec.Code
	}

	require.Equal(t, http.StatusOK, do("down"))
	require.True(t, store.IsDown())
	require.Equal(t, http.StatusOK, do("up"))
	require.False(t, store.IsDown())
	require.Equal(t, http.StatusNotFound, do("sideways"))

	require.Nil(t, photos.NewMemoryControl(nil, nil), "only a memory bucket has a control")
}

func TestMemoryControl_AHeaderPutsTheBucketDownForThatRequestOnly(t *testing.T) {
	store := objectstore.NewMemoryStore()
	ctl := photos.NewMemoryControl(store, httpx.NewResponder(nullRecorder{}))
	var seen error
	handler := ctl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, seen = store.List(r.Context(), "")
	}))

	req := httptest.NewRequest(http.MethodGet, "/x", nil)
	req.Header.Set(photos.TestHeader, "down")
	handler.ServeHTTP(httptest.NewRecorder(), req)
	require.ErrorIs(t, seen, objectstore.ErrDown)

	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/x", nil))
	require.NoError(t, seen, "a request without the header finds it up")
	require.False(t, store.IsDown())
}
