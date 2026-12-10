package doctorlink_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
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
	}).Route("/children/{childId}/doctor-links", func(r chi.Router) {
		r.Post("/", h.Create)
		r.Get("/", h.List)
		r.Post("/{linkId}/revoke", h.Revoke)
	})
	r.Post("/doctor-links/view", h.View)
	e.router = r
	return e
}

func (e *env) do(t *testing.T, path string, body any) *httptest.ResponseRecorder {
	t.Helper()
	return e.send(t, http.MethodPost, path, body)
}

func (e *env) send(t *testing.T, method, path string, body any) *httptest.ResponseRecorder {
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
	e.router.ServeHTTP(rec, httptest.NewRequest(method, path, &buf))
	return rec
}

func (e *env) createPath() string { return "/children/" + e.f.childID.String() + "/doctor-links" }

func (e *env) revokePath(id any) string { return fmt.Sprintf("%s/%v/revoke", e.createPath(), id) }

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

// makeLink creates a link through the API and returns its id and token.
func (e *env) makeLink(t *testing.T, body map[string]any) (id, token string) {
	t.Helper()
	rec := e.do(t, e.createPath(), body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	made := decodeBody(t, rec)
	return made["link"].(map[string]any)["id"].(string), made["token"].(string)
}

func (e *env) view(t *testing.T, token string) *httptest.ResponseRecorder {
	t.Helper()
	return e.do(t, "/doctor-links/view", map[string]string{"token": token})
}

func TestHandler_ListSplitsActiveFromPreviousAndShowsTheLastOpening(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	cutID, _ := e.makeLink(t, validCreate())
	_, openedToken := e.makeLink(t, validCreate())
	require.Equal(t, http.StatusOK, e.view(t, openedToken).Code)
	require.Equal(t, http.StatusOK, e.send(t, http.MethodPost, e.revokePath(cutID), nil).Code)
	expired := seed(t, e.pool, e.f, 3*24*time.Hour, -time.Hour, nil)

	rec := e.send(t, http.MethodGet, e.createPath(), nil)
	require.Equal(t, http.StatusOK, rec.Code)
	body := decodeBody(t, rec)
	active := body["active"].([]any)
	previous := body["previous"].([]any)
	require.Len(t, active, 1)
	require.NotNil(t, active[0].(map[string]any)["lastOpenedAt"], "the family sees when it was last opened")
	require.NotContains(t, active[0], "endedAt")
	require.Len(t, previous, 2)
	reasons := map[string]string{}
	for _, p := range previous {
		l := p.(map[string]any)
		require.NotEmpty(t, l["endedAt"])
		reasons[l["id"].(string)] = l["endReason"].(string)
	}
	require.Equal(t, map[string]string{cutID: "revoked", expired.String(): "expired"}, reasons)
	require.NotContains(t, rec.Body.String(), "token")
}

func TestHandler_ListIsAnEmptyPairNotNull(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	rec := e.send(t, http.MethodGet, e.createPath(), nil)
	require.JSONEq(t, `{"active":[],"previous":[]}`, rec.Body.String())
}

func TestHandler_RevokeCutsAtOnceAndIsIdempotent(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	id, token := e.makeLink(t, validCreate())
	require.Equal(t, http.StatusOK, e.view(t, token).Code)

	cut := e.send(t, http.MethodPost, e.revokePath(id), nil)
	require.Equal(t, http.StatusOK, cut.Code, cut.Body.String())
	link := decodeBody(t, cut)["link"].(map[string]any)
	require.NotNil(t, link["revokedAt"])
	require.Equal(t, http.StatusNotFound, e.view(t, token).Code, "D4: the next opening is refused")

	again := e.send(t, http.MethodPost, e.revokePath(id), nil)
	require.Equal(t, http.StatusOK, again.Code)
	require.Equal(t, link["revokedAt"], decodeBody(t, again)["link"].(map[string]any)["revokedAt"])
}

func TestHandler_RevokeRefusals(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	expired := seed(t, e.pool, e.f, 3*24*time.Hour, -time.Hour, nil)
	ended := e.send(t, http.MethodPost, e.revokePath(expired), nil)
	require.Equal(t, http.StatusConflict, ended.Code)
	require.Equal(t, "doctor_link_ended", decodeBody(t, ended)["error"])

	other := newEnv(t, account.PlanPaid)
	otherID, _ := other.makeLink(t, validCreate())
	require.Equal(t, http.StatusNotFound, e.send(t, http.MethodPost, e.revokePath(otherID), nil).Code, "a link of another child")
	require.Equal(t, http.StatusNotFound, e.send(t, http.MethodPost, e.revokePath(uuid.NewString()), nil).Code)
	badID := e.send(t, http.MethodPost, e.revokePath("not-a-uuid"), nil)
	require.Equal(t, http.StatusNotFound, badID.Code)
	require.Equal(t, "link_not_found", decodeBody(t, badID)["error"], "a malformed id is refused before the database is asked")
	require.Equal(t, http.StatusNotFound, e.send(t, http.MethodGet, "/children/not-a-uuid/doctor-links", nil).Code)
}

func TestHandler_ListAndRevokeFailuresAreServerErrors(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	id, _ := e.makeLink(t, validCreate())
	e.pool.Close()
	require.Equal(t, http.StatusInternalServerError, e.send(t, http.MethodGet, e.createPath(), nil).Code)
	require.Equal(t, http.StatusInternalServerError, e.send(t, http.MethodPost, e.revokePath(id), nil).Code)
}

// specs/105, US3: what the family chose is what the doctor gets, for as long as it chose.
func TestHandler_TheChosenSectionsAndValidityAreWhatTheDoctorGets(t *testing.T) {
	e := newEnv(t, account.PlanPaid)
	seedRecord(t, e.pool, e.f)
	rec := e.do(t, e.createPath(), map[string]any{"sections": []string{"record", "consultations"}, "validity": "24h"})
	require.Equal(t, http.StatusCreated, rec.Code)
	made := decodeBody(t, rec)
	link := made["link"].(map[string]any)
	require.WithinDuration(t, mustTime(t, link["createdAt"]).Add(24*time.Hour), mustTime(t, link["expiresAt"]), time.Second)

	opened := decodeBody(t, e.view(t, made["token"].(string)))
	require.Contains(t, opened, "record")
	require.Contains(t, opened, "consultations")
	require.NotContains(t, opened, "vaccinations")
	require.NotContains(t, opened, "growth")
	require.Equal(t, link["expiresAt"], opened["expiresAt"])
	require.ElementsMatch(t, []any{"record", "consultations"}, opened["sections"])
}

// specs/105, US4: the plan is decided by the server each time; nothing is deleted when it ends.
func TestHandler_WhenThePlanEndsNothingIsLostAndItComesBack(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t, account.PlanPaid)
	id, token := e.makeLink(t, validCreate())
	var expires string
	first := decodeBody(t, e.view(t, token))
	expires = first["expiresAt"].(string)

	_, err := e.pool.Exec(ctx, `UPDATE accounts SET plan = 'free' WHERE id = $1`, e.f.accountID)
	require.NoError(t, err)
	require.Equal(t, http.StatusNotFound, e.view(t, token).Code, "it does not open on the free plan")
	refused := e.do(t, e.createPath(), validCreate())
	require.Equal(t, http.StatusUnprocessableEntity, refused.Code)
	require.Equal(t, "doctor_link", decodeBody(t, refused)["reason"])
	list := e.send(t, http.MethodGet, e.createPath(), nil)
	require.Equal(t, http.StatusOK, list.Code)
	require.Len(t, decodeBody(t, list)["active"], 1, "the free plan still sees what it made")
	spare := seed(t, e.pool, e.f, time.Hour, time.Hour, nil)
	require.Equal(t, http.StatusOK, e.send(t, http.MethodPost, e.revokePath(spare), nil).Code, "and can cut it")

	_, err = e.pool.Exec(ctx, `UPDATE accounts SET plan = 'paid' WHERE id = $1`, e.f.accountID)
	require.NoError(t, err)
	back := e.view(t, token)
	require.Equal(t, http.StatusOK, back.Code)
	require.Equal(t, expires, decodeBody(t, back)["expiresAt"], "until its original expiry")
	_ = id
}
