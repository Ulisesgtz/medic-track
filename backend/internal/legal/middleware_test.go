package legal

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/authmw/authmwtest"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// guarded is the guard behind a session, over one allowed route and one that is not.
func guarded(t *testing.T, r *Repository, withSession bool) (func(method, path, clerkUserID string) *httptest.ResponseRecorder, *int) {
	t.Helper()
	responder := httpx.NewResponder(discardRecorder{})
	verifier := authmwtest.NewVerifier(t, responder)
	reached := new(int)
	ok := func(w http.ResponseWriter, _ *http.Request) {
		*reached++
		responder.WriteNoContent(w)
	}
	mux := chi.NewRouter()
	mux.Group(func(mux chi.Router) {
		if withSession {
			mux.Use(verifier.Middleware)
		}
		mux.Use(RequireAccepted(responder, r))
		mux.Get("/accounts/me", ok)
		mux.Get("/family", ok)
	})
	return func(method, path, clerkUserID string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, nil)
		req.Header.Set("Authorization", "Bearer "+verifier.Token(t, clerkUserID))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}, reached
}

func TestRepository_PendingForClerkUser(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	clerkID := "user_legal_" + uuid.NewString()
	_, err := pool.Exec(context.Background(), `UPDATE accounts SET clerk_user_id = $2 WHERE id = $1`, account, clerkID)
	require.NoError(t, err)
	check := func(id string) bool {
		p, err := r.PendingForClerkUser(context.Background(), id)
		require.NoError(t, err)
		return p
	}

	require.False(t, check("user_without_account"), "a session without an account passes")
	require.True(t, check(clerkID), "never")
	accept(t, pool, r, account, first)
	require.True(t, check(clerkID), "outdated")
	accept(t, pool, r, account, second)
	require.False(t, check(clerkID), "accepted, a later minor change asks nothing")
}

func TestRequireAccepted(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	clerkID := "user_legal_" + uuid.NewString()
	_, err := pool.Exec(context.Background(), `UPDATE accounts SET clerk_user_id = $2 WHERE id = $1`, account, clerkID)
	require.NoError(t, err)
	do, reached := guarded(t, r, true)

	rec := do(http.MethodGet, "/family", clerkID)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.JSONEq(t, `{"error":"legal_acceptance_pending","message":"Revisa y acepta los Términos y el Aviso de privacidad para continuar."}`, rec.Body.String())
	require.Zero(t, *reached)
	require.Equal(t, http.StatusNoContent, do(http.MethodGet, "/accounts/me", clerkID).Code)

	accept(t, pool, r, account, second)
	require.Equal(t, http.StatusNoContent, do(http.MethodGet, "/family", clerkID).Code, "accepting frees the account on the next request")
}

func TestRequireAccepted_ADatabaseFailureDoesNotLetThrough(t *testing.T) {
	down := testPool(t)
	down.Close()
	do, reached := guarded(t, NewRepository(down, twoRounds(t)), true)

	require.Equal(t, http.StatusInternalServerError, do(http.MethodGet, "/family", "user_x").Code)
	require.Zero(t, *reached)
}

// Without a session there is nothing to ask: the session middleware is the one that rejects.
func TestRequireAccepted_WithoutASessionItDoesNotAsk(t *testing.T) {
	do, reached := guarded(t, NewRepository(nil, twoRounds(t)), false)

	require.Equal(t, http.StatusNoContent, do(http.MethodGet, "/family", "user_x").Code)
	require.Equal(t, 1, *reached)
}
