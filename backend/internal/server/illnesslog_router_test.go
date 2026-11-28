package server_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
)

// TestRouter_TheIllnessLogIsNeverTheChildsPhonesNorAPausedAccounts (specs/082, T011): the log's routes exist, none is in the closed
// list of the child's phone and none is allowed while the account waits to be deleted (a paused account can't write down).
func TestRouter_TheIllnessLogIsNeverTheChildsPhonesNorAPausedAccounts(t *testing.T) {
	w := newWorld(t)
	mux, ok := w.router.(*chi.Mux)
	require.True(t, ok)

	found := map[string]bool{}
	require.NoError(t, chi.Walk(mux, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if strings.Contains(route, "illness-log") {
			key := method + " " + route
			found[key] = true
			require.False(t, phoneRoutes[key], "%s must not be a route of the child's phone", key)
			require.False(t, accountdeletion.AllowedWhilePending[key], "%s must not work for an account waiting to be deleted", key)
			require.NotContains(t, route, "/child-device")
		}
		return nil
	}))
	require.True(t, found["GET /children/{childId}/illness-log"])
	require.True(t, found["POST /children/{childId}/illness-log"])
	for _, k := range []string{"GET /children/{childId}/illness-log/chart", "PUT /children/{childId}/illness-log/{entryId}", "DELETE /children/{childId}/illness-log/{entryId}", "GET /accounts/{accountId}/illness-log", "GET /accounts/{accountId}/illness-log/chart", "POST /accounts/{accountId}/illness-log", "PUT /accounts/{accountId}/illness-log/{entryId}", "DELETE /accounts/{accountId}/illness-log/{entryId}"} {
		require.True(t, found[k], k)
	}
}
