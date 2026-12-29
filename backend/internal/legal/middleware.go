package legal

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/authmw"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// AllowedWhilePending are the only routes with a session that an account with the acceptance pending can use (method + chi
// route pattern, specs/111 research R4): know what is missing, accept, download its data, delete itself or take that back,
// read and cancel its subscription, and turn this device's reminders off to sign out. A new route is blocked for such an
// account unless it is added here.
var AllowedWhilePending = map[string]bool{
	"GET /accounts/me": true,
	"POST /accounts/{accountId}/legal-acceptance":        true,
	"POST /accounts/{accountId}/data-export":             true,
	"GET /accounts/{accountId}/deletion":                 true,
	"POST /accounts/{accountId}/deletion":                true,
	"POST /accounts/{accountId}/deletion/cancel":         true,
	"GET /accounts/{accountId}/subscription":             true,
	"POST /accounts/{accountId}/subscription/cancel":     true,
	"POST /accounts/{accountId}/reminder-devices/remove": true,
}

// RequireAccepted returns middleware, to be used after RequireSession, that answers 409 legal_acceptance_pending to an
// account that has not accepted what is in force, on every route but AllowedWhilePending. A session without an account
// passes: it is about to create one. It asks the database on every request (nothing cached), so accepting frees the
// account on the next one. The 409 is an expected state, repeated by every open screen: it is not written to error_logs.
func RequireAccepted(responder *httpx.Responder, repo *Repository) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			clerkUserID, ok := authmw.ClerkUserIDFromContext(r.Context())
			if !ok || AllowedWhilePending[r.Method+" "+chi.RouteContext(r.Context()).RoutePattern()] {
				next.ServeHTTP(w, r)
				return
			}
			pending, err := repo.PendingForClerkUser(r.Context(), clerkUserID)
			if err != nil {
				responder.WriteJSONError(r.Context(), w, http.StatusInternalServerError, "internal_error", "Could not verify the account", nil)
				return
			}
			if pending {
				responder.WriteJSONUnlogged(w, http.StatusConflict, httpx.ErrorBody("legal_acceptance_pending",
					"Revisa y acepta los Términos y el Aviso de privacidad para continuar."))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
