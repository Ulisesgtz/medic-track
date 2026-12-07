package server_test

import (
	"context"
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
		"DELETE /children/{childId}/document-uploads/{uploadId}", "PUT /children/{childId}/documents/{documentId}",
		"DELETE /children/{childId}/documents/{documentId}", "GET /accounts/{accountId}/documents", "POST /accounts/{accountId}/documents",
		"GET /accounts/{accountId}/documents/{documentId}", "PUT /accounts/{accountId}/documents/{documentId}",
		"DELETE /accounts/{accountId}/documents/{documentId}", "POST /accounts/{accountId}/document-uploads",
		"DELETE /accounts/{accountId}/document-uploads/{uploadId}", "GET /accounts/{accountId}/documents/{documentId}/files/{fileId}",
	} {
		require.True(t, found[k], k)
	}
}

// TestRouter_ThePersonsDocumentsFollowTheSharingSwitchOnTheNextRequest (specs/103, T037): private by default, readable (not writable)
// by a Tutor while the person shares, and cut again on the very next request when it is turned off.
func TestRouter_ThePersonsDocumentsFollowTheSharingSwitchOnTheNextRequest(t *testing.T) {
	w := newWorld(t)
	tutor := w.verifier.Token(t, w.clerkTutor)
	list := "/accounts/" + w.accountA.String() + "/documents"
	save := "/accounts/" + w.accountA.String() + "/documents"

	require.Equal(t, http.StatusForbidden, w.do(t, http.MethodGet, list, tutor, "").Code, "private by default")
	_, err := w.pool.Exec(context.Background(), `INSERT INTO own_consultation_sharing (account_id, shared) VALUES ($1, true)`, w.accountA)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, list, tutor, "").Code, "shared: reads")
	require.Equal(t, http.StatusForbidden, w.do(t, http.MethodPost, save, tutor, `{}`).Code, "shared: never writes")
	_, err = w.pool.Exec(context.Background(), `UPDATE own_consultation_sharing SET shared = false WHERE account_id = $1`, w.accountA)
	require.NoError(t, err)
	require.Equal(t, http.StatusForbidden, w.do(t, http.MethodGet, list, tutor, "").Code, "cut on the next request")
}

// specs/103 D9: the 403 of the access check answers with its own fixed text: nothing of the body the person sent (a title, a link)
// comes back, and the same text is what error_logs gets.
func TestRouter_TheDocumentsForbiddenAnswerNeverEchoesWhatWasSent(t *testing.T) {
	w := newWorld(t)
	tutor := w.verifier.Token(t, w.clerkTutor)
	body := `{"title":"TITULO-RECONOCIBLE-4417","type":"other","studyDate":"2026-01-01","links":[{"url":"https://enlace-reconocible-4417.example/a"}]}`
	rec := w.do(t, http.MethodPost, "/accounts/"+w.accountA.String()+"/documents", tutor, body)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.NotContains(t, rec.Body.String(), "4417")
}
