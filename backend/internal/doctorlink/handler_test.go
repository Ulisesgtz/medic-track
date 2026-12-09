package doctorlink_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/securetoken"
)

type capture struct {
	mu      sync.Mutex
	entries []errorlog.Entry
}

func (c *capture) Create(_ context.Context, e *errorlog.Entry) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = append(c.entries, *e)
	return nil
}

func (c *capture) all() []errorlog.Entry {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]errorlog.Entry(nil), c.entries...)
}

type env struct {
	router http.Handler
	log    *capture
	pool   *pgxpool.Pool
	f      family
}

// newEnv wires the handler behind a stand-in of the access middleware (the real levels are walked by the server's router test).
func newEnv(t *testing.T, plan account.Plan) *env {
	t.Helper()
	pool := testPool(t)
	e := &env{log: &capture{}, pool: pool, f: newFamily(t, pool, plan)}
	h := doctorlink.NewHandler(newRepo(pool), newViewer(pool), httpx.NewResponder(e.log))
	r := chi.NewRouter()
	r.With(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Full, ActorAccountID: e.f.accountID})))
		})
	}).Post("/children/{childId}/doctor-links", h.Create)
	r.Post("/doctor-links/view", h.View)
	e.router = r
	return e
}

func (e *env) do(t *testing.T, path string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	switch b := body.(type) {
	case string:
		buf.WriteString(b)
	case nil:
	default:
		require.NoError(t, json.NewEncoder(&buf).Encode(b))
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, &buf))
	return rec
}

func (e *env) createPath() string { return "/children/" + e.f.childID.String() + "/doctor-links" }

func decodeBody(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var out map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out), rec.Body.String())
	return out
}

func validCreate() map[string]any {
	return map[string]any{"sections": []string{"consultations", "record", "vaccinations", "growth"}, "validity": "7d", "note": "Dra. López"}
}

func TestHandler_CreateThenTheDoctorOpensIt(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	seedRecord(t, e.pool, e.f)

	created := e.do(t, e.createPath(), validCreate())
	require.Equal(t, http.StatusCreated, created.Code, created.Body.String())
	body := decodeBody(t, created)
	token := body["token"].(string)
	_, ok := securetoken.ParseToken(token)
	require.True(t, ok)
	link := body["link"].(map[string]any)
	require.Equal(t, "Dra. López", link["note"])
	require.Equal(t, map[string]any{"firstName": "Ana"}, link["createdBy"])
	require.Nil(t, link["lastOpenedAt"])
	require.Nil(t, link["revokedAt"])
	require.NotContains(t, created.Body.String(), "tokenHash")

	opened := e.do(t, "/doctor-links/view", map[string]string{"token": token})
	require.Equal(t, http.StatusOK, opened.Code, opened.Body.String())
	require.Equal(t, "no-store", opened.Header().Get("Cache-Control"))
	require.Equal(t, "no-referrer", opened.Header().Get("Referrer-Policy"))
	require.Equal(t, "noindex, nofollow", opened.Header().Get("X-Robots-Tag"))
	view := decodeBody(t, opened)
	require.Equal(t, "Mateo", view["child"].(map[string]any)["firstName"])
	require.Len(t, view["consultations"], 1)
	require.NotContains(t, opened.Body.String(), "Dra. López\"}", "the family's note never reaches the doctor")
	require.NotContains(t, strings.ToLower(opened.Body.String()), `"note":"dra. lópez"`)
	require.WithinDuration(t, time.Now(), mustTime(t, view["viewedAt"]), 5*time.Second)
	require.Empty(t, e.log.all())
}

func mustTime(t *testing.T, v any) time.Time {
	t.Helper()
	parsed, err := time.Parse(time.RFC3339, v.(string))
	require.NoError(t, err)
	return parsed
}

func TestHandler_CreateRefusals(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	secret := "NOTA-SECRETA-" + uuid.NewString()

	for name, c := range map[string]struct {
		body any
		code string
	}{
		"no sections":     {map[string]any{"sections": []string{}, "validity": "7d"}, "invalid_sections"},
		"repeated":        {map[string]any{"sections": []string{"record", "record"}, "validity": "7d"}, "invalid_sections"},
		"unknown section": {map[string]any{"sections": []string{"photos"}, "validity": "7d"}, "invalid_sections"},
		"bad validity":    {map[string]any{"sections": []string{"record"}, "validity": "1y"}, "invalid_validity"},
		"long note":       {map[string]any{"sections": []string{"record"}, "validity": "7d", "note": secret + strings.Repeat("x", 60)}, "invalid_note"},
		"not json":        {"esto no es json", "invalid_request"},
	} {
		rec := e.do(t, e.createPath(), c.body)
		require.Equal(t, http.StatusBadRequest, rec.Code, name)
		require.Equal(t, c.code, decodeBody(t, rec)["error"], name)
	}

	missing := e.do(t, "/children/"+uuid.NewString()+"/doctor-links", validCreate())
	require.Equal(t, http.StatusNotFound, missing.Code)
	bad := e.do(t, "/children/not-a-uuid/doctor-links", validCreate())
	require.Equal(t, http.StatusNotFound, bad.Code)

	require.Eventually(t, func() bool { return len(e.log.all()) >= 7 }, 3*time.Second, 20*time.Millisecond)
	for _, entry := range e.log.all() {
		require.NotContains(t, entry.Message, secret, "a note is never written to error_logs")
	}
}

func TestHandler_CreatePlanAndLimit(t *testing.T) {
	free := newEnv(t, account.PlanFree)
	rec := free.do(t, free.createPath(), validCreate())
	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	body := decodeBody(t, rec)
	require.Equal(t, "freemium_consultation_limit_exceeded", body["error"])
	require.Equal(t, "doctor_link", body["reason"])

	paid := newEnv(t, account.PlanPaid)
	for i := 0; i < doctorlink.MaxActivePerChild; i++ {
		require.Equal(t, http.StatusCreated, paid.do(t, paid.createPath(), validCreate()).Code)
	}
	over := paid.do(t, paid.createPath(), validCreate())
	require.Equal(t, http.StatusConflict, over.Code)
	require.Equal(t, "doctor_link_limit", decodeBody(t, over)["error"])
}

func TestHandler_ViewEveryFailureIsTheSame404AndNeverLogged(t *testing.T) {
	ctx := context.Background()
	mk := func(t *testing.T, e *env) (token string, linkID uuid.UUID) {
		rec := e.do(t, e.createPath(), validCreate())
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		body := decodeBody(t, rec)
		id, err := uuid.Parse(body["link"].(map[string]any)["id"].(string))
		require.NoError(t, err)
		return body["token"].(string), id
	}
	unknown, _, err := securetoken.NewToken()
	require.NoError(t, err)

	cases := map[string]func(t *testing.T, e *env) any{
		"bad shape": func(t *testing.T, e *env) any { return map[string]string{"token": "xyz"} },
		"empty":     func(t *testing.T, e *env) any { return map[string]string{"token": ""} },
		"not json":  func(t *testing.T, e *env) any { return "esto no es json" },
		"no body":   func(t *testing.T, e *env) any { return nil },
		"too large": func(t *testing.T, e *env) any { return `{"token":"` + strings.Repeat("a", 10_000) + `"}` },
		"unknown":   func(t *testing.T, e *env) any { return map[string]string{"token": unknown} },
		"cut": func(t *testing.T, e *env) any {
			token, id := mk(t, e)
			_, err := e.pool.Exec(ctx, `UPDATE doctor_links SET revoked_at = now() WHERE id = $1`, id)
			require.NoError(t, err)
			return map[string]string{"token": token}
		},
		"expired": func(t *testing.T, e *env) any {
			token, id := mk(t, e)
			_, err := e.pool.Exec(ctx, `UPDATE doctor_links SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = $1`, id)
			require.NoError(t, err)
			return map[string]string{"token": token}
		},
		"hidden child": func(t *testing.T, e *env) any {
			token, _ := mk(t, e)
			hideChild(t, e.pool, e.f)
			return map[string]string{"token": token}
		},
		"account being deleted": func(t *testing.T, e *env) any {
			token, _ := mk(t, e)
			_, err := e.pool.Exec(ctx, `INSERT INTO account_deletions (account_id, scheduled_for) VALUES ($1, now() + interval '30 days')`, e.f.accountID)
			require.NoError(t, err)
			return map[string]string{"token": token}
		},
		"free plan": func(t *testing.T, e *env) any {
			token, _ := mk(t, e)
			_, err := e.pool.Exec(ctx, `UPDATE accounts SET plan = 'free' WHERE id = $1`, e.f.accountID)
			require.NoError(t, err)
			return map[string]string{"token": token}
		},
	}
	var first string
	for name, setup := range cases {
		e := newEnv(t, account.PlanPaid)
		rec := e.do(t, "/doctor-links/view", setup(t, e))
		require.Equal(t, http.StatusNotFound, rec.Code, name)
		require.JSONEq(t, `{"error":"link_unavailable","message":"This link is no longer available"}`, rec.Body.String(), name)
		if first == "" {
			first = rec.Body.String()
		}
		require.Equal(t, first, rec.Body.String(), name+": the answer tells nothing")
		require.Equal(t, "no-store", rec.Header().Get("Cache-Control"), name)
		require.Equal(t, "no-referrer", rec.Header().Get("Referrer-Policy"), name)
		require.Equal(t, "noindex, nofollow", rec.Header().Get("X-Robots-Tag"), name)
		time.Sleep(20 * time.Millisecond)
		require.Empty(t, e.log.all(), name+": what anyone can provoke is not written to error_logs")
	}
}

// A failing database is a logged 500, not the doctor's «unavailable» and not a created link: the family and the team can tell.
func TestHandler_DatabaseFailuresAreLoggedServerErrors(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	created := e.do(t, e.createPath(), validCreate())
	token := decodeBody(t, created)["token"].(string)
	e.pool.Close()

	rec := e.do(t, e.createPath(), validCreate())
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	rec = e.do(t, "/doctor-links/view", map[string]string{"token": token})
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	require.NotContains(t, rec.Body.String(), "link_unavailable")
	require.Eventually(t, func() bool { return len(e.log.all()) >= 2 }, 3*time.Second, 20*time.Millisecond)
}
