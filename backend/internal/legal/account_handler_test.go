package legal

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// accountRoutes serves the two routes of an account about the documents (specs/111).
func accountRoutes(r *Repository) http.Handler {
	h := NewHandler(r, httpx.NewResponder(discardRecorder{}))
	mux := chi.NewRouter()
	mux.Post("/accounts/{accountId}/legal-acceptance", h.Accept)
	mux.Put("/accounts/{accountId}/legal-notice", h.CloseNotice)
	return mux
}

func send(t *testing.T, h http.Handler, method, path, body string) (int, map[string]any) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
	decoded := map[string]any{}
	if rec.Body.Len() > 0 {
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &decoded))
	}
	return rec.Code, decoded
}

func acceptanceBody(t *testing.T, v Versions) string {
	t.Helper()
	b, err := json.Marshal(Acceptance{TermsVersion: v.Terms, PrivacyVersion: v.Privacy, ConsentVersion: v.Consent,
		AcceptsDocuments: true, ConsentsHealthData: true, DeclaresAdultAndAuthority: true})
	require.NoError(t, err)
	return string(b)
}

func TestHandler_Accept_KeepsTheFirstDate(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	accept(t, pool, r, account, first)
	h := accountRoutes(r)
	path := "/accounts/" + account.String() + "/legal-acceptance"

	code, body := send(t, h, http.MethodPost, path, acceptanceBody(t, third))
	require.Equal(t, http.StatusOK, code, body)
	require.Equal(t, "accepted", body["status"])
	require.Equal(t, third.Terms, body["termsVersion"])
	require.Equal(t, third.Privacy, body["privacyVersion"])
	require.Equal(t, []any{}, body["changes"])

	code, again := send(t, h, http.MethodPost, path, acceptanceBody(t, third))
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, body["acceptedAt"], again["acceptedAt"])

	// Only rows are added: the previous acceptance is still there.
	var rows int
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT count(*) FROM legal_acceptances WHERE account_id = $1`, account).Scan(&rows))
	require.Equal(t, 2, rows)
}

func TestHandler_Accept_Rejected(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	path := "/accounts/" + account.String() + "/legal-acceptance"
	incomplete := "Marca las tres casillas para continuar."

	unmarked := strings.Replace(acceptanceBody(t, third), `"consentsHealthData":true`, `"consentsHealthData":false`, 1)
	for name, c := range map[string]struct {
		body          string
		status        int
		code, message string
	}{
		"no body":      {"", http.StatusBadRequest, "legal_acceptance_required", incomplete},
		"null":         {"null", http.StatusBadRequest, "legal_acceptance_required", incomplete},
		"empty object": {"{}", http.StatusBadRequest, "legal_acceptance_incomplete", incomplete},
		"one unmarked": {unmarked, http.StatusBadRequest, "legal_acceptance_incomplete", incomplete},
		"old version":  {acceptanceBody(t, second), http.StatusConflict, "legal_version_outdated", "Los documentos cambiaron. Revísalos y acéptalos de nuevo."},
		"not json":     {"{", http.StatusBadRequest, "validation_error", "Malformed JSON body"},
		"huge":         {`{"termsVersion":"` + strings.Repeat("a", maxAcceptanceBodyBytes) + `"}`, http.StatusBadRequest, "validation_error", "Malformed JSON body"},
	} {
		code, body := send(t, accountRoutes(r), http.MethodPost, path, c.body)
		require.Equal(t, c.status, code, name)
		require.Equal(t, map[string]any{"error": c.code, "message": c.message}, body, name)
	}
	require.Equal(t, StatusNever, state(t, r, account).Status, "nothing is saved")
}

func TestHandler_CloseNotice_IsIdempotent(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	accept(t, pool, r, account, second)
	require.NotEmpty(t, state(t, r, account).Changes)

	for range 2 {
		code, _ := send(t, accountRoutes(r), http.MethodPut, "/accounts/"+account.String()+"/legal-notice", "")
		require.Equal(t, http.StatusNoContent, code)
	}
	require.Empty(t, state(t, r, account).Changes)
}

func TestHandler_AccountRoutes_MalformedIDAndDatabaseDown(t *testing.T) {
	pool := testPool(t)
	down := testPool(t)
	down.Close()
	r, broken := NewRepository(pool, twoRounds(t)), NewRepository(down, twoRounds(t))

	for _, c := range []struct{ method, route, body string }{
		{http.MethodPost, "/legal-acceptance", acceptanceBody(t, third)},
		{http.MethodPut, "/legal-notice", ""},
	} {
		code, body := send(t, accountRoutes(r), c.method, "/accounts/nope"+c.route, c.body)
		require.Equal(t, http.StatusNotFound, code, c.route)
		require.Equal(t, "account_not_found", body["error"])

		code, body = send(t, accountRoutes(broken), c.method, "/accounts/"+uuid.NewString()+c.route, c.body)
		require.Equal(t, http.StatusInternalServerError, code, c.route)
		require.Equal(t, "internal_error", body["error"])
	}
}

// The state is read after saving: if that read fails the answer is a 500, never a made up state.
func TestHandler_Accept_TheStateCannotBeRead(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	accept(t, pool, r, account, second)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	h := NewHandler(r, httpx.NewResponder(discardRecorder{}))
	rec := httptest.NewRecorder()
	h.writeState(ctx, rec, account)
	require.Equal(t, http.StatusInternalServerError, rec.Code)
}
