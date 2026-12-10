package server_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/ratelimit"
	"github.com/Ulisesgtz/medic-track/backend/internal/server"
)

type limitRecorder struct{}

func (limitRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// A request that is over the limit is answered 429 before it reaches any handler, so the router can be built with no
// handlers at all: the ones under the limit reach a nil handler and Recoverer turns that into a 500, which is "not 429".
func TestRouter_RateLimits(t *testing.T) {
	responder := httpx.NewResponder(limitRecorder{})
	router := server.NewRouter(server.Deps{
		Responder:       responder,
		FrontendOrigin:  "http://localhost:5173",
		RequireSession:  func(next http.Handler) http.Handler { return next },
		RateLimit:       ratelimit.Middleware(ratelimit.New(5, time.Minute), responder, 1),
		StrictRateLimit: ratelimit.Middleware(ratelimit.New(2, time.Minute), responder, 1),
	})

	status := func(method, path string) int {
		req := httptest.NewRequest(method, path, nil)
		req.RemoteAddr = "10.0.0.1:1234"
		req.Header.Set("X-Forwarded-For", "203.0.113.9")
		rec := httptest.NewRecorder()
		func() {
			defer func() { _ = recover() }() // a nil handler may panic outside Recoverer's reach: the limit is what is tested
			router.ServeHTTP(rec, req)
		}()
		return rec.Code
	}

	// The strict routes: the third request in the window is refused. (The general limiter also counts them.)
	require.NotEqual(t, http.StatusTooManyRequests, status(http.MethodPost, "/reminders/actions/taken"))
	require.NotEqual(t, http.StatusTooManyRequests, status(http.MethodPost, "/reminders/actions/taken"))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, "/reminders/actions/taken"))
	// The strict counter is shared by the invitation routes: it is already spent for this client.
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, "/family/invitations/preview"))
	// A route that is not strict still has the general limit (5 per minute: three were spent above, one more got a 429 first).
	require.NotEqual(t, http.StatusTooManyRequests, status(http.MethodGet, "/catalog/countries"))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodGet, "/catalog/countries"))
}

// specs/085: reading the state of a reminder's dose is as strictly limited as marking it (the same token, the same public route).
func TestRouter_TheReminderStatusHasTheStrictLimit(t *testing.T) {
	responder := httpx.NewResponder(limitRecorder{})
	router := server.NewRouter(server.Deps{
		Responder:       responder,
		FrontendOrigin:  "http://localhost:5173",
		RequireSession:  func(next http.Handler) http.Handler { return next },
		RateLimit:       ratelimit.Middleware(ratelimit.New(50, time.Minute), responder, 1),
		StrictRateLimit: ratelimit.Middleware(ratelimit.New(2, time.Minute), responder, 1),
	})
	status := func() int {
		req := httptest.NewRequest(http.MethodPost, "/reminders/actions/status", nil)
		req.RemoteAddr = "10.0.0.1:1234"
		req.Header.Set("X-Forwarded-For", "203.0.113.9")
		rec := httptest.NewRecorder()
		func() {
			defer func() { _ = recover() }()
			router.ServeHTTP(rec, req)
		}()
		return rec.Code
	}
	require.NotEqual(t, http.StatusTooManyRequests, status())
	require.NotEqual(t, http.StatusTooManyRequests, status())
	require.Equal(t, http.StatusTooManyRequests, status())
}

// specs/105: what a doctor's link answers is limited as strictly as the child's phone link: nobody can try tokens in bulk.
func TestRouter_TheDoctorLinkViewHasTheStrictLimit(t *testing.T) {
	responder := httpx.NewResponder(limitRecorder{})
	router := server.NewRouter(server.Deps{
		Responder:       responder,
		FrontendOrigin:  "http://localhost:5173",
		RequireSession:  func(next http.Handler) http.Handler { return next },
		RateLimit:       ratelimit.Middleware(ratelimit.New(50, time.Minute), responder, 1),
		StrictRateLimit: ratelimit.Middleware(ratelimit.New(2, time.Minute), responder, 1),
		DoctorLink:      doctorlink.NewHandler(nil, nil, responder),
	})
	status := func() int {
		req := httptest.NewRequest(http.MethodPost, "/doctor-links/view", nil)
		req.RemoteAddr = "10.0.0.1:1234"
		req.Header.Set("X-Forwarded-For", "203.0.113.9")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec.Code
	}
	require.Equal(t, http.StatusNotFound, status())
	require.Equal(t, http.StatusNotFound, status())
	require.Equal(t, http.StatusTooManyRequests, status())
}
