package account_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
)

// currentVersions is what a signup accepts today.
func currentVersions() legal.Versions { return legal.Embedded().Current() }

// A NUL byte is not valid text in Postgres: the insert of the acceptance fails after the account's.
var unstorable = legal.Versions{Terms: "\x00", Privacy: "x", Consent: "x"}

func rowsOf(t *testing.T, pool *pgxpool.Pool, query string, args ...any) (n int) {
	t.Helper()
	require.NoError(t, pool.QueryRow(context.Background(), query, args...).Scan(&n))
	return n
}

func acceptancesOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) int {
	return rowsOf(t, pool, `SELECT count(*) FROM legal_acceptances WHERE account_id = $1`, id)
}

func TestRepository_CreateAccepted_SavesTheAccountAndItsAcceptanceTogether(t *testing.T) {
	pool := testPool(t)
	repo := account.NewRepository(pool)
	acc := newLegacyAccount(uniqueEmail("repo.accepted"))

	require.NoError(t, repo.CreateAccepted(context.Background(), acc, currentVersions()))

	require.Equal(t, 1, acceptancesOf(t, pool, acc.ID))
	require.Equal(t, legal.StatusAccepted, acc.Legal.Status)
}

// FR-007: no account without its evidence, and no evidence without its account.
func TestRepository_CreateAccepted_IsAllOrNothing(t *testing.T) {
	pool := testPool(t)
	repo := account.NewRepository(pool)

	email := uniqueEmail("repo.noevidence")
	require.Error(t, repo.CreateAccepted(context.Background(), newLegacyAccount(email), unstorable))
	require.Zero(t, rowsOf(t, pool, `SELECT count(*) FROM accounts WHERE email = $1`, email))

	bad := newLegacyAccount(uniqueEmail("repo.badchild"))
	bad.Children[0].FirstName = strings.Repeat("a", 101)
	require.ErrorIs(t, repo.CreateAccepted(context.Background(), bad, currentVersions()), account.ErrInvalidNameFormat)
	require.Zero(t, acceptancesOf(t, pool, bad.ID))
	require.Zero(t, rowsOf(t, pool, `SELECT count(*) FROM accounts WHERE email = $1`, bad.Email))
}

func TestRepository_LinkByEmailAccepted(t *testing.T) {
	pool := testPool(t)
	repo := account.NewRepository(pool)
	ctx := context.Background()
	legacy := newLegacyAccount(uniqueEmail("repo.linkaccepted"))
	require.NoError(t, repo.Create(ctx, legacy))
	require.Zero(t, acceptancesOf(t, pool, legacy.ID), "a seed account has accepted nothing")

	_, err := repo.LinkByEmailAccepted(ctx, uniqueClerkUserID("bad"), legacy.Email, unstorable)
	require.Error(t, err)
	require.Zero(t, rowsOf(t, pool, `SELECT count(*) FROM accounts WHERE id = $1 AND clerk_user_id IS NOT NULL`, legacy.ID), "not linked either")

	linked, err := repo.LinkByEmailAccepted(ctx, uniqueClerkUserID("ok"), legacy.Email, currentVersions())
	require.NoError(t, err)
	require.Equal(t, legacy.ID, linked.ID)
	require.Equal(t, legal.StatusAccepted, linked.Legal.Status)
	require.Equal(t, 1, acceptancesOf(t, pool, legacy.ID))

	_, err = repo.LinkByEmailAccepted(ctx, uniqueClerkUserID("none"), uniqueEmail("repo.nobody"), currentVersions())
	require.ErrorIs(t, err, account.ErrAccountNotFound)
}

// The service is the real path: it never creates without the accepted versions.
func TestService_CreateAccount_WithoutAcceptedVersions(t *testing.T) {
	pool := testPool(t)
	svc := account.NewService(account.NewRepository(pool))
	email := uniqueEmail("service.noacceptance")

	_, err := svc.CreateAccount(context.Background(), account.CreateAccountInput{
		FirstName: "Ana", LastName: "Gómez", Email: email, ClerkUserID: uniqueClerkUserID("noaccept"),
	})

	require.ErrorIs(t, err, legal.ErrAcceptanceRequired)
	require.Zero(t, rowsOf(t, pool, `SELECT count(*) FROM accounts WHERE email = $1`, email))
}

// A failure reading the acceptances is never answered as "accepted".
func TestRepository_GetByID_LegalStateUnavailable(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	_, err := account.NewRepository(closedPool(t, dsn)).GetByID(context.Background(), uuid.New())
	require.Error(t, err)
}

// withAcceptance adds to a signup body the acceptance of the versions in force, unless the test says something about it.
func withAcceptance(body map[string]any) map[string]any {
	if _, ok := body["legalAcceptance"]; ok {
		return body
	}
	out := map[string]any{"legalAcceptance": acceptanceBody()}
	for k, v := range body {
		out[k] = v
	}
	return out
}

func acceptanceBody() map[string]any {
	v := currentVersions()
	return map[string]any{"termsVersion": v.Terms, "privacyVersion": v.Privacy, "consentVersion": v.Consent,
		"acceptsDocuments": true, "consentsHealthData": true, "declaresAdultAndAuthority": true}
}

func legalOf(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var resp struct {
		Legal map[string]any `json:"legal"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.NotNil(t, resp.Legal, rec.Body.String())
	return resp.Legal
}

// D1 and D2: nothing is created without the three boxes and the versions in force.
func TestHandler_CreateAccount_RequiresTheAcceptance(t *testing.T) {
	router, pool, verifier := newTestRouterWithPool(t)

	incomplete, outdated, invented := acceptanceBody(), acceptanceBody(), acceptanceBody()
	incomplete["consentsHealthData"] = false
	outdated["termsVersion"] = "2020-01-01"
	invented["consentVersion"] = ""

	for name, tc := range map[string]struct {
		acceptance any
		status     int
		code       string
	}{
		"no object (an old app)": {nil, http.StatusBadRequest, "legal_acceptance_required"},
		"a box not marked":       {incomplete, http.StatusBadRequest, "legal_acceptance_incomplete"},
		"an old version":         {outdated, http.StatusConflict, "legal_version_outdated"},
		"an invented version":    {invented, http.StatusConflict, "legal_version_outdated"},
	} {
		t.Run(name, func(t *testing.T) {
			email := uniqueEmail("handler.legal")
			token := newAuthedRequestSetup(t, verifier, email)

			rec := doPost(t, router, token, map[string]any{"firstName": "Ana", "lastName": "Gómez", "legalAcceptance": tc.acceptance})

			require.Equal(t, tc.status, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), `"`+tc.code+`"`)
			require.Zero(t, rowsOf(t, pool, `SELECT count(*) FROM accounts WHERE email = $1`, email))
		})
	}
}

// The order of contracts/api.md: a session that already has its account is answered before asking for anything.
func TestHandler_CreateAccount_AnExistingAccountNeedsNoAcceptance(t *testing.T) {
	router, verifier := newTestRouter(t)
	token := newAuthedRequestSetup(t, verifier, uniqueEmail("handler.legal.again"))

	first := doPost(t, router, token, map[string]any{"firstName": "Ana", "lastName": "Gómez"})
	require.Equal(t, http.StatusCreated, first.Code, first.Body.String())
	accepted := legalOf(t, first)
	require.Equal(t, "accepted", accepted["status"])
	require.Equal(t, currentVersions().Terms, accepted["termsVersion"])
	require.Equal(t, currentVersions().Privacy, accepted["privacyVersion"])
	require.NotEmpty(t, accepted["acceptedAt"])
	require.Equal(t, []any{}, accepted["changes"])

	again := doPost(t, router, token, map[string]any{"legalAcceptance": nil})
	require.Equal(t, http.StatusOK, again.Code, again.Body.String())
	require.Equal(t, accepted, legalOf(t, again))
}

// An account from before the sign-in that is linked by its e-mail keeps the acceptance that came with the request.
func TestHandler_CreateAccount_LinkingALegacyAccountRecordsTheAcceptance(t *testing.T) {
	router, pool, verifier := newTestRouterWithPool(t)
	email := uniqueEmail("handler.legal.link")
	legacy := newLegacyAccount(email)
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), legacy))
	token := newAuthedRequestSetup(t, verifier, email)

	rec := doPost(t, router, token, map[string]any{"firstName": "Ana", "lastName": "Gómez"})

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "accepted", legalOf(t, rec)["status"])
	require.Equal(t, 1, acceptancesOf(t, pool, legacy.ID))
}

// The three states, on the reads of an account.
func TestHandler_AccountResponses_SayWhereTheAccountStands(t *testing.T) {
	router, pool, verifier := newTestRouterWithPool(t)
	ctx := context.Background()
	legacy := newLegacyAccount(uniqueEmail("handler.legal.states"))
	clerkID := uniqueClerkUserID("states")
	legacy.ClerkUserID = &clerkID
	require.NoError(t, account.NewRepository(pool).Create(ctx, legacy))
	token := verifier.Token(t, clerkID)

	me := func() map[string]any {
		req := httptest.NewRequest(http.MethodGet, "/accounts/me", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		return legalOf(t, rec)
	}
	accept := func(terms, privacy, consent string) {
		_, err := pool.Exec(ctx, `INSERT INTO legal_acceptances (account_id, terms_version, privacy_version, consent_version)
			VALUES ($1, $2, $3, $4)`, legacy.ID, terms, privacy, consent)
		require.NoError(t, err)
	}

	never := me()
	require.Equal(t, map[string]any{"status": "never", "acceptedAt": nil, "termsVersion": nil, "privacyVersion": nil, "changes": []any{}}, never)

	accept("2000-01-01", "2000-01-01", "2000-01-01")
	outdated := me()
	require.Equal(t, "outdated", outdated["status"])
	require.Equal(t, "2000-01-01", outdated["termsVersion"])

	v := currentVersions()
	accept(v.Terms, v.Privacy, v.Consent)
	require.Equal(t, "accepted", me()["status"])

	// The other answers with the account say it too.
	req := httptest.NewRequest(http.MethodGet, "/accounts/"+legacy.ID.String(), nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	require.Equal(t, "accepted", legalOf(t, rec)["status"])

	req = httptest.NewRequest(http.MethodPost, "/accounts/"+legacy.ID.String()+"/children", strings.NewReader(`{"firstName":"Eva","lastName":"Gómez","birthDate":"2021-01-15"}`))
	rec = httptest.NewRecorder()
	_, err := pool.Exec(ctx, `UPDATE accounts SET plan = 'paid' WHERE id = $1`, legacy.ID)
	require.NoError(t, err)
	router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "accepted", legalOf(t, rec)["status"])
}
