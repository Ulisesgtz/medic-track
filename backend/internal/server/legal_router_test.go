package server_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
	"github.com/Ulisesgtz/medic-track/backend/internal/server"
)

// specs/111 (User Story 3): with the acceptance pending, a session does nothing but accept, leave or take its things, and
// no treatment stops.

// makeNever leaves the account as one from before the documents: nothing accepted.
func (w *world) makeNever(t *testing.T, accountID uuid.UUID) {
	t.Helper()
	_, err := w.pool.Exec(context.Background(), `DELETE FROM legal_acceptances WHERE account_id = $1`, accountID)
	require.NoError(t, err)
}

// makeOutdated leaves only an acceptance of a version that is no longer enough.
func (w *world) makeOutdated(t *testing.T, accountID uuid.UUID) {
	t.Helper()
	w.makeNever(t, accountID)
	require.NoError(t, legal.NewRepository(w.pool, legal.Embedded()).Accept(context.Background(), accountID,
		legal.Versions{Terms: "2000-01-01", Privacy: "2000-01-01", Consent: "2000-01-01"}))
}

// openRoute says whether a route does not look at a Clerk session. The public ones are listed one by one: a route with a
// session registered outside the guarded group is neither here nor refused, and the walk below fails.
func openRoute(key, route string) bool {
	return publicRoutes[key] || phoneRoutes[key] || strings.HasPrefix(route, "/catalog/") || strings.HasPrefix(route, "/payments/fake/")
}

func TestRouter_APendingAcceptanceOnlyOpensTheClosedList(t *testing.T) {
	for name, pend := range map[string]func(*world, *testing.T, uuid.UUID){
		"never":    (*world).makeNever,
		"outdated": (*world).makeOutdated,
	} {
		t.Run(name, func(t *testing.T) {
			w := newWorld(t)
			pend(w, t, w.accountA)
			token := w.verifier.Token(t, w.clerkA)

			blocked, allowed := 0, 0
			require.NoError(t, chi.Walk(w.router.(chi.Routes), func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
				route = strings.TrimSuffix(route, "/")
				key := method + " " + route
				if openRoute(key, route) || method == http.MethodOptions || method == http.MethodHead {
					return nil
				}
				path := param.ReplaceAllStringFunc(route, func(p string) string {
					if p == "{accountId}" {
						return w.accountA.String()
					}
					return uuid.NewString()
				})
				rec := w.do(t, method, path, token, `{}`)
				if legal.AllowedWhilePending[key] {
					allowed++
					require.NotContains(t, rec.Body.String(), "legal_acceptance_pending", "%s is allowed while pending", key)
					require.NotEqual(t, http.StatusNotFound, rec.Code, "%s reaches its handler", key)
					return nil
				}
				blocked++
				require.Equal(t, http.StatusConflict, rec.Code, "%s: %s", key, rec.Body.String())
				require.Contains(t, rec.Body.String(), "legal_acceptance_pending", key)
				return nil
			}))
			require.Equal(t, len(legal.AllowedWhilePending), allowed, "every allowed route exists")
			require.Greater(t, blocked, 80, "the walk reached the whole API")

			// Somebody else is not affected.
			require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/children/"+w.childA.String()+"/consultations", w.verifier.Token(t, w.clerkTutor), "").Code)
		})
	}
}

func TestRouter_AcceptingFreesTheAccountAndASessionWithoutOnePasses(t *testing.T) {
	w := newWorld(t)
	w.makeNever(t, w.accountA)
	token := w.verifier.Token(t, w.clerkA)
	consultations := "/children/" + w.childA.String() + "/consultations"
	require.Equal(t, http.StatusConflict, w.do(t, http.MethodGet, consultations, token, "").Code)

	current := legal.Embedded().Current()
	body, err := json.Marshal(legal.Acceptance{TermsVersion: current.Terms, PrivacyVersion: current.Privacy, ConsentVersion: current.Consent,
		AcceptsDocuments: true, ConsentsHealthData: true, DeclaresAdultAndAuthority: true})
	require.NoError(t, err)
	rec := w.do(t, http.MethodPost, "/accounts/"+w.accountA.String()+"/legal-acceptance", token, string(body))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"status":"accepted"`)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, consultations, token, "").Code)

	// Whoever has no account yet is about to create it.
	stranger := w.verifier.Token(t, "user_router_without_account")
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/reminders/config", stranger, "").Code)
	require.NotContains(t, w.do(t, http.MethodGet, "/family", stranger, "").Body.String(), "legal_acceptance_pending")
}

// The app is mounted under "/" (NewHandler): the allowed list must still recognize its routes.
func TestRouter_TheAllowedListAlsoWorksMounted(t *testing.T) {
	var deps server.Deps
	w := newWorld(t, func(d *server.Deps) { deps = *d })
	w.router = server.NewHandler(deps)
	w.makeNever(t, w.accountA)
	token := w.verifier.Token(t, w.clerkA)

	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/accounts/me", token, "").Code)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/accounts/"+w.accountA.String()+"/deletion", token, "").Code)
	require.Equal(t, http.StatusConflict, w.do(t, http.MethodGet, "/family", token, "").Code)
}

func TestRouter_APendingAccountCanReadAndCancelItsSubscriptionButNotSubscribe(t *testing.T) {
	w := newWorld(t)
	token := w.verifier.Token(t, w.clerkA)
	base := "/accounts/" + w.accountA.String() + "/subscription"
	rec := w.do(t, http.MethodPost, base, token, "")
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var made struct {
		CheckoutURL string `json:"checkoutUrl"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &made))
	_, id, found := strings.Cut(made.CheckoutURL, "sub=")
	require.True(t, found, made.CheckoutURL)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodPost, "/payments/fake/"+id+"/approve", "", "").Code)

	w.makeOutdated(t, w.accountA)
	rec = w.do(t, http.MethodGet, base, token, "")
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"status":"active"`)
	rec = w.do(t, http.MethodPost, base, token, "")
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "legal_acceptance_pending")
	rec = w.do(t, http.MethodPost, base+"/cancel", token, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"renews":false`)
}

func TestRouter_APendingAccountCanTurnItsDeviceOffToSignOut(t *testing.T) {
	w := newWorld(t)
	token := w.verifier.Token(t, w.clerkA)
	endpoint := "https://push.example.com/" + uuid.NewString()
	device, _, err := reminder.NewRepository(w.pool).UpsertDevice(context.Background(), w.accountA, endpoint, "p", "a")
	require.NoError(t, err)
	w.makeNever(t, w.accountA)

	rec := w.do(t, http.MethodPost, "/accounts/"+w.accountA.String()+"/reminder-devices/remove", token, `{"endpoint":"`+endpoint+`"}`)
	require.Equal(t, http.StatusNoContent, rec.Code, rec.Body.String())
	var active bool
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT active FROM reminder_devices WHERE id = $1`, device.ID).Scan(&active))
	require.False(t, active)
}

func TestRouter_APausedAccountIsToldItIsPausedBeforeThePendingAcceptance(t *testing.T) {
	w := newWorld(t)
	w.makeNever(t, w.accountA)
	_, err := w.pool.Exec(context.Background(), `INSERT INTO account_deletions (account_id, scheduled_for) VALUES ($1, now() + interval '30 days')`, w.accountA)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = w.pool.Exec(context.Background(), `DELETE FROM account_deletions WHERE account_id = $1`, w.accountA)
	})
	token := w.verifier.Token(t, w.clerkA)
	account := "/accounts/" + w.accountA.String()

	for _, c := range []struct{ method, path string }{
		{http.MethodGet, "/family"},
		{http.MethodPost, account + "/legal-acceptance"},
		{http.MethodPut, account + "/legal-notice"},
	} {
		rec := w.do(t, c.method, c.path, token, `{}`)
		require.Equal(t, http.StatusConflict, rec.Code, c.path)
		require.Contains(t, rec.Body.String(), "account_deletion_pending", c.path)
	}
}

func TestRouter_ThePendingAcceptanceIsNotWrittenToErrorLogs(t *testing.T) {
	recorder := &countingRecorder{}
	w := newWorld(t, func(d *server.Deps) { d.Responder = httpx.NewResponder(recorder) })
	w.makeNever(t, w.accountA)

	require.Equal(t, http.StatusConflict, w.do(t, http.MethodGet, "/family", w.verifier.Token(t, w.clerkA), "").Code)
	// Control: what is a failure does get written. The log is written in the background, so waiting for this one, asked later,
	// is what makes the absence of the other mean something.
	require.Equal(t, http.StatusForbidden, w.do(t, http.MethodGet, "/accounts/"+w.accountA.String(), w.verifier.Token(t, w.clerkB), "").Code)
	require.Eventually(t, func() bool { return len(recorder.all()) > 0 }, 5*time.Second, 5*time.Millisecond)
	entries := recorder.all()
	require.Len(t, entries, 1)
	require.Equal(t, http.StatusForbidden, *entries[0].HTTPStatus)
}

func TestRouter_IfTheAcceptanceCannotBeReadNobodyGetsThrough(t *testing.T) {
	down, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	down.Close()
	w := newWorld(t, func(d *server.Deps) {
		d.Legal = legal.NewHandler(legal.NewRepository(down, legal.Embedded()), d.Responder)
	})

	rec := w.do(t, http.MethodGet, "/children/"+w.childA.String()+"/consultations", w.verifier.Token(t, w.clerkA), "")
	require.Equal(t, http.StatusInternalServerError, rec.Code, rec.Body.String())
}

// D9 (FR-029): what keeps a treatment going does not look at the owner's acceptance. The reminder's sending is in
// internal/reminder (legal_pending_test.go), where its clock and sender are controlled.
func TestRouter_APendingOwnerStopsNoTreatment(t *testing.T) {
	ctx := context.Background()
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	owner := w.verifier.Token(t, w.clerkA)
	rec := w.do(t, http.MethodPost, "/children/"+w.childA.String()+"/doctor-links", owner, `{"sections":["record"],"validity":"7d"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var link struct {
		Token string `json:"token"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &link))
	device, _, err := reminder.NewRepository(w.pool).UpsertDevice(ctx, w.accountA, "https://push.example.com/"+uuid.NewString(), "p", "a")
	require.NoError(t, err)
	w.makeNever(t, w.accountA)

	dose := "/consultations/" + w.consultationA.String() + "/doses/" + w.doseA.String()
	ok := func(name string, rec *httptest.ResponseRecorder) {
		require.Equal(t, http.StatusOK, rec.Code, "%s: %s", name, rec.Body.String())
	}
	token := reminder.SignActionToken("test-secret", w.doseA, device.ID, time.Now().Add(time.Hour))
	ok("«Tomada» from the reminder", w.do(t, http.MethodPost, "/reminders/actions/taken", "", `{"token":"`+token+`"}`))
	ok("the child's phone reads", w.doDevice(t, http.MethodGet, "/child-device/children/"+w.childA.String()+"/overview?from=2026-01-15T00:00:00Z&to=2026-01-16T00:00:00Z", w.deviceCredential, ""))
	ok("the child's phone marks", w.doDevice(t, http.MethodPatch, "/child-device"+dose, w.deviceCredential, `{"taken":true}`))
	ok("the doctor's view", w.do(t, http.MethodPost, "/doctor-links/view", "", `{"token":"`+link.Token+`"}`))
	tutor := w.verifier.Token(t, w.clerkTutor)
	ok("another Tutor sees", w.do(t, http.MethodGet, "/children/"+w.childA.String()+"/consultations", tutor, ""))
	ok("another Tutor marks", w.do(t, http.MethodPatch, dose, tutor, `{"taken":true}`))
}
