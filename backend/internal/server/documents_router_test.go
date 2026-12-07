package server_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
)

// TestRouter_TheDocumentsAreNeverTheChildsPhoneNorAPausedAccounts (specs/103, T019): the routes exist, none is in the closed list of
// the child's phone and none is allowed while the account waits to be deleted (a paused account can neither upload nor save).
func TestRouter_TheDocumentsAreNeverTheChildsPhoneNorAPausedAccounts(t *testing.T) {
	w := newWorld(t)
	mux, ok := w.router.(*chi.Mux)
	require.True(t, ok)

	found := map[string]bool{}
	require.NoError(t, chi.Walk(mux, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if strings.Contains(route, "/documents") || strings.Contains(route, "/document-uploads") {
			key := method + " " + route
			found[key] = true
			require.False(t, phoneRoutes[key], "%s must not be a route of the child's phone", key)
			require.False(t, accountdeletion.AllowedWhilePending[key], "%s must not work for an account waiting to be deleted", key)
			require.NotContains(t, route, "/child-device")
		}
		return nil
	}))
	for _, k := range []string{
		"GET /children/{childId}/documents", "POST /children/{childId}/documents", "GET /children/{childId}/documents/{documentId}",
		"GET /children/{childId}/documents/{documentId}/files/{fileId}", "POST /children/{childId}/document-uploads",
		"DELETE /children/{childId}/document-uploads/{uploadId}",
	} {
		require.True(t, found[k], k)
	}
}
