package server_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
	"github.com/Ulisesgtz/medic-track/backend/internal/authmw/authmwtest"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/catalog"
	"github.com/Ulisesgtz/medic-track/backend/internal/childdevice"
	"github.com/Ulisesgtz/medic-track/backend/internal/childmerge"
	"github.com/Ulisesgtz/medic-track/backend/internal/childprofile"
	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/dataexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/historyexport"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
	"github.com/Ulisesgtz/medic-track/backend/internal/ownership"
	"github.com/Ulisesgtz/medic-track/backend/internal/payments"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
	"github.com/Ulisesgtz/medic-track/backend/internal/securetoken"
	"github.com/Ulisesgtz/medic-track/backend/internal/server"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

type noopRecorder struct{}

func (noopRecorder) Create(context.Context, *errorlog.Entry) error { return nil }

// world is two tutors, each with a child and a consultation, behind the real
// router: what one session can and cannot reach of the other's data.
type world struct {
	router   http.Handler
	verifier *authmwtest.Verifier

	clerkA, clerkB string
	// Specs/032: people of A's family (and one who left), each with their own account and no children of their own.
	clerkTutor, clerkCaregiver, clerkKid, clerkRemoved string
	pool                                               *pgxpool.Pool
	// emails is each session's verified e-mail, what the (fake) Clerk answers to the family's invitations.
	emails        map[string]string
	accountA      uuid.UUID
	childA        uuid.UUID
	consultationA uuid.UUID
	doseA         uuid.UUID
	// Specs/033: a supplement routine of child A (inserted directly: A is on the free plan here) and one of its doses.
	routineA     uuid.UUID
	routineDoseA uuid.UUID
	// Specs/033, part 2: the next appointment of consultation A (inserted directly: A is on the free plan here).
	appointmentA uuid.UUID
	// Specs/099: a doctor of A's family directory.
	doctorA uuid.UUID
	// Specs/047: an active phone of child A (inserted directly) and the credential it sends as `Authorization: Device …`.
	deviceCredential string
	deviceLinkID     uuid.UUID
}

// newWorld builds it; change lets a test replace a dependency of the router.
func newWorld(t *testing.T, change ...func(*server.Deps)) *world {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	responder := httpx.NewResponder(noopRecorder{})
	verifier := authmwtest.NewVerifier(t, responder)

	accountRepo := account.NewRepository(pool)
	consultationSvc := consultation.NewService(consultation.NewRepository(pool))

	suffix := time.Now().UnixNano()
	w := &world{
		verifier:       verifier,
		pool:           pool,
		clerkA:         fmt.Sprintf("user_router_a_%d", suffix),
		clerkB:         fmt.Sprintf("user_router_b_%d", suffix),
		clerkTutor:     fmt.Sprintf("user_router_tutor_%d", suffix),
		clerkCaregiver: fmt.Sprintf("user_router_caregiver_%d", suffix),
		clerkKid:       fmt.Sprintf("user_router_kid_%d", suffix),
		clerkRemoved:   fmt.Sprintf("user_router_removed_%d", suffix),
		emails:         map[string]string{},
	}
	create := func(clerkID, name string) *account.Account {
		acc := &account.Account{
			FirstName: name, LastName: "Prueba", Email: fmt.Sprintf("%s.%d@example.com", name, suffix),
			Plan: account.PlanFree, ClerkUserID: &clerkID,
			Children: []account.Child{{FirstName: "Hijo", LastName: name, BirthDate: time.Now().AddDate(-5, 0, 0)}},
		}
		require.NoError(t, accountRepo.Create(context.Background(), acc))
		w.acceptDocuments(t, acc.ID)
		w.emails[clerkID] = acc.Email
		return acc
	}
	a := create(w.clerkA, "Ana")
	create(w.clerkB, "Beto")
	w.accountA, w.childA = a.ID, a.Children[0].ID
	member := func(clerkID, name, role string, childID *uuid.UUID, status string) {
		acc := &account.Account{FirstName: name, LastName: "Prueba", Email: fmt.Sprintf("%s.%d@example.com", name, suffix), Plan: account.PlanFree, ClerkUserID: &clerkID}
		require.NoError(t, accountRepo.Create(context.Background(), acc))
		w.acceptDocuments(t, acc.ID)
		w.emails[clerkID] = acc.Email
		_, err := pool.Exec(context.Background(), `
			INSERT INTO family_members (family_account_id, account_id, role, child_id, invited_by_account_id, status, ended_at)
			VALUES ($1, $2, $3, $4, $1, $5, CASE WHEN $5 = 'active' THEN NULL ELSE now() END)`, a.ID, acc.ID, role, childID, status)
		require.NoError(t, err)
	}
	member(w.clerkTutor, "Tutor", "tutor", nil, "active")
	member(w.clerkCaregiver, "Cuidadora", "caregiver", nil, "active")
	member(w.clerkKid, "Hijo", "child", &w.childA, "active")
	member(w.clerkRemoved, "Quitado", "tutor", nil, "removed")

	start := "08:00"
	c, err := consultationSvc.CreateConsultation(context.Background(), w.childA, consultation.CreateConsultationInput{
		DoctorName: "Dra. López", ConsultDate: time.Now(), Photo: []byte("fake-jpeg-bytes"),
		Medications: []consultation.CreateMedicationInput{{Name: "Amoxicilina", FrequencyHours: 8, DurationDays: 3, StartTime: &start}},
	})
	require.NoError(t, err)
	w.consultationA = c.ID
	w.doseA = c.Medications[0].Doses[0].ID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO supplement_routines (account_id, child_id, name, period, times, first_date, utc_offset_minutes, generated_until, created_by_account_id)
		VALUES ($1, $2, 'Vitamina D', 'daily', ARRAY['08:00']::time[], current_date, 0, now() + interval '14 days', $1) RETURNING id`, w.accountA, w.childA).Scan(&w.routineA))
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO consultation_appointments (consultation_id, child_id, account_id, starts_at, utc_offset_minutes, created_by_account_id)
		VALUES ($1, $2, $3, now() + interval '3 days', 0, $3) RETURNING id`, w.consultationA, w.childA, w.accountA).Scan(&w.appointmentA))
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO supplement_doses (routine_id, scheduled_at) VALUES ($1, now() + interval '1 hour') RETURNING id`, w.routineA).Scan(&w.routineDoseA))

	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO family_doctors (account_id, name, created_by_account_id) VALUES ($1, 'Dra. Prueba', $1) RETURNING id`, w.accountA).Scan(&w.doctorA))

	credential, credentialHash, err := securetoken.NewToken()
	require.NoError(t, err)
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO child_device_links (child_id, account_id, name, created_by_account_id, status, expires_at, redeemed_at, credential_hash, rotated_at)
		VALUES ($1, $2, 'Teléfono de Ana', $2, 'active', now(), now(), $3, now()) RETURNING id`,
		w.childA, w.accountA, credentialHash).Scan(&w.deviceLinkID))
	w.deviceCredential = credential

	deps := server.Deps{
		Responder:    responder,
		Catalog:      catalog.NewHandler(catalog.NewRepository(pool), responder),
		Account:      account.NewHandler(account.NewService(accountRepo), responder),
		Legal:        legal.NewHandler(legal.NewRepository(pool, legal.Embedded()), responder),
		Consultation: consultation.NewHandler(consultationSvc, responder),
		Reminder: reminder.NewHandler(reminder.NewService(reminder.NewRepository(pool), nil, reminder.Config{
			VAPIDPublicKey: "test-public", VAPIDPrivateKey: "test-private", VAPIDSubject: "test@example.com", ActionSecret: "test-secret",
		}), responder),
		Family: family.NewHandler(family.NewService(family.NewRepository(pool), access.NewRepository(pool),
			family.EmailFunc(func(_ context.Context, clerkUserID string) (string, error) {
				if email, ok := w.emails[clerkUserID]; ok {
					return email, nil
				}
				return "", family.ErrEmailNotVerified
			})), responder),
		Payments:    paymentsHandler(t, pool, responder),
		Supplement:  supplement.NewHandler(supplement.NewService(supplement.NewRepository(pool)), responder),
		Appointment: appointment.NewHandler(appointment.NewService(appointment.NewRepository(pool)), responder),
		ChildDevice: childdevice.NewHandler(childdevice.NewService(childdevice.NewRepository(pool)), responder),
		DoctorLink: doctorlink.NewHandler(doctorlink.NewRepository(pool, consultation.NewRepository(pool)),
			doctorlink.NewViewer(pool, consultation.NewRepository(pool), childrecord.NewRepository(pool), vaccination.NewRepository(pool), growth.NewRepository(pool)), responder),
		Vaccination:  vaccination.NewHandler(vaccination.NewService(vaccination.NewRepository(pool)), responder),
		Cabinet:      cabinet.NewHandler(cabinet.NewService(cabinet.NewRepository(pool)), responder),
		Doctors:      doctors.NewHandler(doctors.NewService(doctors.NewRepository(pool)), responder),
		Growth:       growth.NewHandler(growth.NewService(growth.NewRepository(pool)), responder),
		IllnessLog:   illnesslog.NewHandler(illnesslog.NewService(illnesslog.NewRepository(pool)), responder),
		Documents:    documents.NewHandler(documents.NewService(documents.NewRepository(pool)), responder),
		ChildProfile: childprofile.NewHandler(childprofile.NewService(childprofile.NewRepository(pool)), responder),
		ChildRecord:  childrecord.NewHandler(childrecord.NewRepository(pool), responder),
		ChildMerge:   childmerge.NewHandler(childmerge.NewRepository(pool), responder),
		HistoryExport: historyexport.NewHandler(historyexport.NewService(historyexport.NewRepository(pool), consultation.NewRepository(pool),
			vaccination.NewRepository(pool)), responder),
		AccountDeletion: accountdeletion.NewHandler(accountdeletion.NewService(accountdeletion.NewRepository(pool), pool,
			nil, nil, nil, nil), responder),
		DeletionRepo:   accountdeletion.NewRepository(pool),
		DataExport:     dataexport.NewHandler(responder, pool, nil),
		Ownership:      ownership.NewRepository(pool),
		Access:         access.NewRepository(pool),
		FrontendOrigin: "http://localhost:5173",
		RequireSession: verifier.Middleware,
	}
	for _, c := range change {
		c(&deps)
	}
	w.router = server.NewRouter(deps)
	return w
}

// acceptDocuments leaves the account with the documents in force accepted (specs/111): without it the router refuses it.
func (w *world) acceptDocuments(t *testing.T, accountID uuid.UUID) {
	t.Helper()
	repo := legal.NewRepository(w.pool, legal.Embedded())
	require.NoError(t, repo.Accept(context.Background(), accountID, legal.Embedded().Current()))
}

// The webhook's secret of the tests (the provider signs its notices with it).
const paymentsSecret = "whsec_router_test"

// paymentsHandler is the subscription of the full plan over the real database with the fake provider (specs/045).
func paymentsHandler(t *testing.T, pool *pgxpool.Pool, responder *httpx.Responder) *payments.Handler {
	t.Helper()
	cfg := payments.Config{Driver: payments.DriverFake, FrontendOrigin: "http://localhost:5173", WebhookSecret: paymentsSecret, GraceDays: 7, PriceMXN: 499}
	fake := payments.NewFake(cfg.FrontendOrigin)
	svc := payments.NewService(payments.NewRepository(pool, family.NewRepository(pool)), fake, cfg)
	return payments.NewHandler(svc, responder, cfg).WithFake(fake)
}

func (w *world) do(t *testing.T, method, path, token, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	return rec
}

// doDevice sends the request as the phone of child A: `Authorization: Device …`, never `Bearer`.
func (w *world) doDevice(t *testing.T, method, path, credential, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	if credential != "" {
		req.Header.Set("Authorization", "Device "+credential)
	}
	rec := httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	return rec
}

// A route per resource kind, all of them owned by tutor A.
func (w *world) routes() []struct {
	name, method, path, body string
	ownerStatus              int
} {
	window := "?from=2026-01-15T00:00:00Z&to=2026-01-16T00:00:00Z"
	return []struct {
		name, method, path, body string
		ownerStatus              int
	}{
		{"get account", http.MethodGet, "/accounts/" + w.accountA.String(), "", http.StatusOK},
		// Specs/070: the account's deletion (an empty body is a 400: the word is missing) and the download of all its data.
		// Specs/111: accepting the documents (an empty object is a 400: no box is marked) and closing a minor change's notice.
		{"accept legal documents", http.MethodPost, "/accounts/" + w.accountA.String() + "/legal-acceptance", `{}`, http.StatusBadRequest},
		{"close legal notice", http.MethodPut, "/accounts/" + w.accountA.String() + "/legal-notice", "", http.StatusNoContent},
		{"get deletion", http.MethodGet, "/accounts/" + w.accountA.String() + "/deletion", "", http.StatusOK},
		{"request deletion", http.MethodPost, "/accounts/" + w.accountA.String() + "/deletion", `{}`, http.StatusBadRequest},
		{"cancel deletion", http.MethodPost, "/accounts/" + w.accountA.String() + "/deletion/cancel", "", http.StatusOK},
		{"export my data", http.MethodPost, "/accounts/" + w.accountA.String() + "/data-export", "", http.StatusOK},
		// Specs/058: tutor A's own consultations and appointments. A is on the free plan here: reading reaches the handler, an
		// empty form is a 400 before the plan is asked.
		{"own consultations", http.MethodGet, "/accounts/" + w.accountA.String() + "/consultations", "", http.StatusOK},
		{"create own consultation", http.MethodPost, "/accounts/" + w.accountA.String() + "/consultations", `{}`, http.StatusBadRequest},
		{"own overview", http.MethodGet, "/accounts/" + w.accountA.String() + "/overview" + window, "", http.StatusOK},
		{"own as-needed", http.MethodGet, "/accounts/" + w.accountA.String() + "/as-needed", "", http.StatusOK},
		{"own appointments", http.MethodGet, "/accounts/" + w.accountA.String() + "/appointments", "", http.StatusOK},
		{"create own appointment", http.MethodPost, "/accounts/" + w.accountA.String() + "/appointments", `{}`, http.StatusBadRequest},
		// A is on the free plan here: the history and the PDF of their own consultations answer it is the paid plan's.
		{"search own consultations", http.MethodPost, "/accounts/" + w.accountA.String() + "/consultations/search", `{}`, http.StatusUnprocessableEntity},
		{"own history options", http.MethodGet, "/accounts/" + w.accountA.String() + "/history-options", "", http.StatusUnprocessableEntity},
		{"export own history", http.MethodPost, "/accounts/" + w.accountA.String() + "/export", `{"period":{"kind":"all"},"sections":{"consultations":true}}`, http.StatusUnprocessableEntity},
		// Specs/058: the switch (a missing value is a 400 before anything is asked).
		{"consultation sharing", http.MethodPut, "/accounts/" + w.accountA.String() + "/consultation-sharing", `{}`, http.StatusBadRequest},
		// «Tus avisos» of consultation A, a child's: never one's own consultation shared, so 400 not_shared once past the guard.
		{"my consultation reminders", http.MethodPut, "/consultations/" + w.consultationA.String() + "/my-reminders", `{"on":true}`, http.StatusBadRequest},
		{"personal routines", http.MethodGet, "/accounts/" + w.accountA.String() + "/routines" + window, "", http.StatusOK},
		{"create personal routine", http.MethodPost, "/accounts/" + w.accountA.String() + "/routines", `{}`, http.StatusBadRequest},
		{"personal routines notice", http.MethodPost, "/accounts/" + w.accountA.String() + "/routines/notice-seen", "", http.StatusNoContent},
		{"add child", http.MethodPost, "/accounts/" + w.accountA.String() + "/children", `{}`, http.StatusBadRequest},
		// Specs/062: the family's medicine cabinet, by its owner account. An empty form is a 400; a medicine that is not there, a 404.
		{"list cabinet", http.MethodGet, "/accounts/" + w.accountA.String() + "/medicine-cabinet", "", http.StatusOK},
		{"add to cabinet", http.MethodPost, "/accounts/" + w.accountA.String() + "/medicine-cabinet", `{}`, http.StatusBadRequest},
		{"cabinet item", http.MethodGet, "/accounts/" + w.accountA.String() + "/medicine-cabinet/" + uuid.NewString(), "", http.StatusNotFound},
		{"edit cabinet item", http.MethodPut, "/accounts/" + w.accountA.String() + "/medicine-cabinet/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"remove cabinet item", http.MethodDelete, "/accounts/" + w.accountA.String() + "/medicine-cabinet/" + uuid.NewString(), "", http.StatusNotFound},
		{"cabinet photo", http.MethodGet, "/accounts/" + w.accountA.String() + "/medicine-cabinet/" + uuid.NewString() + "/photo", "", http.StatusNotFound},
		// Specs/099: the family's directory of doctors, by its owner account (and by the doctor). An empty form is a 400. Delete is last:
		// it removes the doctor the routes before it read.
		{"list doctors", http.MethodGet, "/accounts/" + w.accountA.String() + "/doctors", "", http.StatusOK},
		{"add doctor", http.MethodPost, "/accounts/" + w.accountA.String() + "/doctors", `{}`, http.StatusBadRequest},
		{"doctor names", http.MethodGet, "/accounts/" + w.accountA.String() + "/doctors/unlinked-names", "", http.StatusOK},
		{"get doctor", http.MethodGet, "/doctors/" + w.doctorA.String(), "", http.StatusOK},
		{"edit doctor", http.MethodPut, "/doctors/" + w.doctorA.String(), `{}`, http.StatusBadRequest},
		{"delete doctor", http.MethodDelete, "/doctors/" + w.doctorA.String(), "", http.StatusNoContent},
		{"accept disclaimer", http.MethodPost, "/accounts/" + w.accountA.String() + "/disclaimer-acceptance", `{}`, http.StatusBadRequest},
		{"first use guide", http.MethodPut, "/accounts/" + w.accountA.String() + "/first-use-guide", `{}`, http.StatusBadRequest},
		// Specs/074: hiding one's own children (a missing list is a 400 once past the guard).
		{"hidden children", http.MethodPut, "/accounts/" + w.accountA.String() + "/hidden-children", `{}`, http.StatusBadRequest},
		{"reminder settings", http.MethodPatch, "/accounts/" + w.accountA.String() + "/reminder-settings", `{}`, http.StatusBadRequest},
		{"register reminder device", http.MethodPost, "/accounts/" + w.accountA.String() + "/reminder-devices", `{}`, http.StatusBadRequest},
		{"remove reminder device", http.MethodPost, "/accounts/" + w.accountA.String() + "/reminder-devices/remove", `{}`, http.StatusBadRequest},
		{"list consultations", http.MethodGet, "/children/" + w.childA.String() + "/consultations", "", http.StatusOK},
		// Specs/031: tutor A's account is on the free plan here, so the owner reaches the handler and is told it is the paid plan's.
		{"search consultations", http.MethodPost, "/children/" + w.childA.String() + "/consultations/search", `{}`, http.StatusUnprocessableEntity},
		{"history options", http.MethodGet, "/children/" + w.childA.String() + "/history-options", "", http.StatusUnprocessableEntity},
		{"child overview", http.MethodGet, "/children/" + w.childA.String() + "/overview" + window, "", http.StatusOK},
		{"child as-needed", http.MethodGet, "/children/" + w.childA.String() + "/as-needed", "", http.StatusOK},
		{"create consultation", http.MethodPost, "/children/" + w.childA.String() + "/consultations", `{}`, http.StatusBadRequest},
		{"get consultation", http.MethodGet, "/consultations/" + w.consultationA.String(), "", http.StatusOK},
		// Specs/050: the prescription photo alone (read access, no plan of its own) and the history's PDF data (read access; the owner
		// is on the free plan here, so a valid request reaches the handler and is told it is the paid plan's).
		{"get consultation photo", http.MethodGet, "/consultations/" + w.consultationA.String() + "/photo", "", http.StatusOK},
		{"export history", http.MethodPost, "/children/" + w.childA.String() + "/export", `{"period":{"kind":"all"},"sections":{"consultations":true,"vaccinations":true}}`, http.StatusUnprocessableEntity},
		{"mark dose", http.MethodPatch, "/consultations/" + w.consultationA.String() + "/doses/" + w.doseA.String(), `{"taken":true}`, http.StatusOK},
		// The owner reaches the handler, which knows no such medication (a real one would be ended for good).
		{"end treatment", http.MethodPost, "/consultations/" + w.consultationA.String() + "/medications/" + uuid.NewString() + "/end", "", http.StatusNotFound},
		// Specs/051: the owner reaches the handler; an empty edit is a 400 (no version, no medications).
		{"edit consultation", http.MethodPut, "/consultations/" + w.consultationA.String(), `{}`, http.StatusBadRequest},
		// Specs/095: the owner reaches the handler, which knows no such medication.
		{"record given dose", http.MethodPost, "/consultations/" + w.consultationA.String() + "/medications/" + uuid.NewString() + "/given", `{"givenAt":"2026-01-01T00:00:00Z"}`, http.StatusNotFound},
		{"correct given dose", http.MethodPatch, "/consultations/" + w.consultationA.String() + "/medications/" + uuid.NewString() + "/given/" + uuid.NewString(), `{"givenAt":"2026-01-01T00:00:00Z"}`, http.StatusNotFound},
		{"delete given dose", http.MethodDelete, "/consultations/" + w.consultationA.String() + "/medications/" + uuid.NewString() + "/given/" + uuid.NewString(), "", http.StatusNotFound},
		{"extend treatment", http.MethodPost, "/consultations/" + w.consultationA.String() + "/medications/" + uuid.NewString() + "/extend", `{"doses":2}`, http.StatusNotFound},
		// Specs/033: the owner reaches the handler (an empty form is a 400; the free plan is only asked once the form is valid).
		{"list routines", http.MethodGet, "/children/" + w.childA.String() + "/routines" + window, "", http.StatusOK},
		{"create routine", http.MethodPost, "/children/" + w.childA.String() + "/routines", `{}`, http.StatusBadRequest},
		{"get routine", http.MethodGet, "/routines/" + w.routineA.String() + window, "", http.StatusOK},
		{"mark routine dose", http.MethodPatch, "/routines/" + w.routineA.String() + "/doses/" + w.routineDoseA.String(), `{"taken":true}`, http.StatusOK},
		{"my routine reminders", http.MethodPut, "/routines/" + w.routineA.String() + "/my-reminders", `{"enabled":false}`, http.StatusOK},
		{"routine done", http.MethodPost, "/routines/" + w.routineA.String() + "/done", `{"from":"2026-01-15T00:00:00Z","to":"2026-01-16T00:00:00Z"}`, http.StatusConflict},
		// In this order: the owner is on the free plan, so editing and resuming are the plan's and pausing and finishing never are.
		{"edit routine", http.MethodPatch, "/routines/" + w.routineA.String(), `{}`, http.StatusBadRequest},
		{"routine activity type", http.MethodPut, "/routines/" + w.routineA.String() + "/activity-type", `{"activityType":"sports"}`, http.StatusBadRequest},
		{"pause routine", http.MethodPost, "/routines/" + w.routineA.String() + "/pause", "", http.StatusOK},
		{"resume routine", http.MethodPost, "/routines/" + w.routineA.String() + "/resume", `{"utcOffsetMinutes":0}`, http.StatusUnprocessableEntity},
		{"finish routine", http.MethodPost, "/routines/" + w.routineA.String() + "/finish", "", http.StatusOK},
		// Specs/060: «mark routine dose» above marked one of its doses, so it is finished, never deleted.
		{"delete routine", http.MethodDelete, "/routines/" + w.routineA.String(), "", http.StatusConflict},
		// Specs/033, part 2: the next appointment. Reading, one's own reminders and marking never need the plan; creating and editing do (an empty form is a 400 first).
		// Specs/047: an empty name is a 400 before the plan is asked; it is a Full route (a Caregiver gets 403).
		{"list device links", http.MethodGet, "/children/" + w.childA.String() + "/device-links", "", http.StatusOK},
		{"remove device link", http.MethodPost, "/children/" + w.childA.String() + "/device-links/" + uuid.NewString() + "/revoke", "", http.StatusNotFound},
		{"choose device reminders", http.MethodPatch, "/children/" + w.childA.String() + "/device-links/" + uuid.NewString(), `{"reminderDetail":"generic"}`, http.StatusNotFound},
		{"create device link", http.MethodPost, "/children/" + w.childA.String() + "/device-links", `{}`, http.StatusBadRequest},
		// Specs/105: the doctor's link is a Full route; an empty form is a 400 before the plan is asked. (The doctor's own route is public.)
		{"create doctor link", http.MethodPost, "/children/" + w.childA.String() + "/doctor-links", `{}`, http.StatusBadRequest},
		{"list doctor links", http.MethodGet, "/children/" + w.childA.String() + "/doctor-links", "", http.StatusOK},
		{"cut doctor link", http.MethodPost, "/children/" + w.childA.String() + "/doctor-links/" + uuid.NewString() + "/revoke", "", http.StatusNotFound},
		{"child appointments", http.MethodGet, "/children/" + w.childA.String() + "/appointments", "", http.StatusOK},
		{"consultation appointment", http.MethodGet, "/consultations/" + w.consultationA.String() + "/appointment", "", http.StatusOK},
		{"create appointment of a child", http.MethodPost, "/children/" + w.childA.String() + "/appointments", `{}`, http.StatusBadRequest},
		{"create appointment", http.MethodPost, "/consultations/" + w.consultationA.String() + "/appointments", `{}`, http.StatusBadRequest},
		{"get appointment", http.MethodGet, "/appointments/" + w.appointmentA.String(), "", http.StatusOK},
		// Specs/046: the vaccination card. An empty form is a 400 (nothing is asked of the database first); a dose that is not there, a 404.
		{"list vaccinations", http.MethodGet, "/children/" + w.childA.String() + "/vaccinations", "", http.StatusOK},
		{"record vaccination", http.MethodPost, "/children/" + w.childA.String() + "/vaccinations", `{}`, http.StatusBadRequest},
		{"correct vaccination", http.MethodPatch, "/children/" + w.childA.String() + "/vaccinations/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"delete vaccination", http.MethodDelete, "/children/" + w.childA.String() + "/vaccinations/" + uuid.NewString(), "", http.StatusNotFound},
		{"list card photos", http.MethodGet, "/children/" + w.childA.String() + "/vaccine-card-photos", "", http.StatusOK},
		{"save card photo", http.MethodPost, "/children/" + w.childA.String() + "/vaccine-card-photos", `{}`, http.StatusBadRequest},
		{"get card photo", http.MethodGet, "/children/" + w.childA.String() + "/vaccine-card-photos/" + uuid.NewString(), "", http.StatusNotFound},
		{"delete card photo", http.MethodDelete, "/children/" + w.childA.String() + "/vaccine-card-photos/" + uuid.NewString(), "", http.StatusNotFound},
		// Specs/063: the growth record; the owner is on the free plan here, so the chart reaches the handler and is the paid plan's.
		{"list growth", http.MethodGet, "/children/" + w.childA.String() + "/growth-measurements", "", http.StatusOK},
		{"add growth", http.MethodPost, "/children/" + w.childA.String() + "/growth-measurements", `{}`, http.StatusBadRequest},
		{"correct growth", http.MethodPut, "/children/" + w.childA.String() + "/growth-measurements/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"remove growth", http.MethodDelete, "/children/" + w.childA.String() + "/growth-measurements/" + uuid.NewString(), "", http.StatusNotFound},
		{"choose growth table", http.MethodPut, "/children/" + w.childA.String() + "/growth-reference", `{"sex":"female"}`, http.StatusNoContent},
		// Specs/082: the illness log. Mark reads and writes down (a Caregiver too); an empty entry is a 400 before the database is asked.
		{"list illness log", http.MethodGet, "/children/" + w.childA.String() + "/illness-log", "", http.StatusOK},
		{"write illness log", http.MethodPost, "/children/" + w.childA.String() + "/illness-log", `{}`, http.StatusBadRequest},
		{"illness chart", http.MethodGet, "/children/" + w.childA.String() + "/illness-log/chart", "", http.StatusUnprocessableEntity},
		{"correct illness log", http.MethodPut, "/children/" + w.childA.String() + "/illness-log/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"delete illness log", http.MethodDelete, "/children/" + w.childA.String() + "/illness-log/" + uuid.NewString(), `{"expectedVersion":1}`, http.StatusNotFound},
		// The person's own log: only the person; a Tutor reads it while they share (TestRouter_APersonsOwnConsultationsOnceShared).
		{"own illness log", http.MethodGet, "/accounts/" + w.accountA.String() + "/illness-log", "", http.StatusOK},
		{"own illness chart", http.MethodGet, "/accounts/" + w.accountA.String() + "/illness-log/chart", "", http.StatusUnprocessableEntity},
		{"write own illness log", http.MethodPost, "/accounts/" + w.accountA.String() + "/illness-log", `{}`, http.StatusBadRequest},
		{"correct own illness log", http.MethodPut, "/accounts/" + w.accountA.String() + "/illness-log/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"delete own illness log", http.MethodDelete, "/accounts/" + w.accountA.String() + "/illness-log/" + uuid.NewString(), `{"expectedVersion":1}`, http.StatusNotFound},
		// Specs/103: the documents of a child. Mark lists, reads and opens; saving and uploading are Full. Without the bucket (this world has
		// none) an empty form is still a 400 before the storage is asked.
		{"list documents", http.MethodGet, "/children/" + w.childA.String() + "/documents", "", http.StatusOK},
		{"get document", http.MethodGet, "/children/" + w.childA.String() + "/documents/" + uuid.NewString(), "", http.StatusNotFound},
		{"open document file", http.MethodGet, "/children/" + w.childA.String() + "/documents/" + uuid.NewString() + "/files/" + uuid.NewString(), "", http.StatusNotFound},
		{"save document", http.MethodPost, "/children/" + w.childA.String() + "/documents", `{}`, http.StatusBadRequest},
		{"upload document file", http.MethodPost, "/children/" + w.childA.String() + "/document-uploads", `{}`, http.StatusBadRequest},
		{"remove document upload", http.MethodDelete, "/children/" + w.childA.String() + "/document-uploads/" + uuid.NewString(), "", http.StatusNotFound},
		{"correct document", http.MethodPut, "/children/" + w.childA.String() + "/documents/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"delete document", http.MethodDelete, "/children/" + w.childA.String() + "/documents/" + uuid.NewString(), "", http.StatusNotFound},
		// The person's own documents: only the person; a Tutor reads them while they share (TestRouter_APersonsOwnConsultationsOnceShared).
		{"own documents", http.MethodGet, "/accounts/" + w.accountA.String() + "/documents", "", http.StatusOK},
		{"own document", http.MethodGet, "/accounts/" + w.accountA.String() + "/documents/" + uuid.NewString(), "", http.StatusNotFound},
		{"own document file", http.MethodGet, "/accounts/" + w.accountA.String() + "/documents/" + uuid.NewString() + "/files/" + uuid.NewString(), "", http.StatusNotFound},
		{"save own document", http.MethodPost, "/accounts/" + w.accountA.String() + "/documents", `{}`, http.StatusBadRequest},
		{"correct own document", http.MethodPut, "/accounts/" + w.accountA.String() + "/documents/" + uuid.NewString(), `{}`, http.StatusBadRequest},
		{"delete own document", http.MethodDelete, "/accounts/" + w.accountA.String() + "/documents/" + uuid.NewString(), "", http.StatusNotFound},
		{"upload own document file", http.MethodPost, "/accounts/" + w.accountA.String() + "/document-uploads", `{}`, http.StatusBadRequest},
		{"remove own document upload", http.MethodDelete, "/accounts/" + w.accountA.String() + "/document-uploads/" + uuid.NewString(), "", http.StatusNotFound},
		{"growth chart", http.MethodGet, "/children/" + w.childA.String() + "/growth-chart", "", http.StatusUnprocessableEntity},
		// Specs/064: correcting the child's own data is Full; an empty body is a 400 before the database is asked.
		{"correct child", http.MethodPut, "/children/" + w.childA.String(), `{}`, http.StatusBadRequest},
		{"get child record", http.MethodGet, "/children/" + w.childA.String() + "/record", "", http.StatusOK},
		{"save child record", http.MethodPut, "/children/" + w.childA.String() + "/record", `{}`, http.StatusBadRequest},
		{"get subscription", http.MethodGet, "/accounts/" + w.accountA.String() + "/subscription", "", http.StatusOK},
		{"subscribe", http.MethodPost, "/accounts/" + w.accountA.String() + "/subscription", "", http.StatusCreated},
		{"cancel subscription", http.MethodPost, "/accounts/" + w.accountA.String() + "/subscription/cancel", "", http.StatusOK},
		{"my appointment reminders", http.MethodPut, "/appointments/" + w.appointmentA.String() + "/my-reminders", `{"enabled":false}`, http.StatusOK},
		{"edit appointment", http.MethodPatch, "/appointments/" + w.appointmentA.String(), `{}`, http.StatusBadRequest},
		{"mark appointment", http.MethodPost, "/appointments/" + w.appointmentA.String() + "/status", `{"status":"done"}`, http.StatusOK},
	}
}

func TestRouter_EveryProtectedRouteNeedsASession(t *testing.T) {
	w := newWorld(t)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			require.Equal(t, http.StatusUnauthorized, w.do(t, rt.method, rt.path, "", rt.body).Code)
			require.Equal(t, http.StatusUnauthorized, w.do(t, rt.method, rt.path, "not-a-real-jwt", rt.body).Code)
		})
	}
	for _, path := range []string{"/accounts/me", "/reminders/config"} {
		require.Equal(t, http.StatusUnauthorized, w.do(t, http.MethodGet, path, "", "").Code, path)
	}
	require.Equal(t, http.StatusUnauthorized, w.do(t, http.MethodPost, "/accounts", "", `{}`).Code)
}

func TestRouter_AnotherTutorsSessionGets403OnEveryRoute(t *testing.T) {
	w := newWorld(t)
	tokenB := w.verifier.Token(t, w.clerkB)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, tokenB, rt.body)
			require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), `"forbidden"`)
		})
	}
}

func TestRouter_ASessionWithoutAnAccountGets403(t *testing.T) {
	w := newWorld(t)
	token := w.verifier.Token(t, "user_router_without_account")
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			require.Equal(t, http.StatusForbidden, w.do(t, rt.method, rt.path, token, rt.body).Code)
		})
	}
}

func TestRouter_NonexistentResourcesAreForbiddenNotNotFound(t *testing.T) {
	w := newWorld(t)
	tokenA := w.verifier.Token(t, w.clerkA)
	for _, path := range []string{
		"/accounts/" + uuid.NewString(),
		"/children/" + uuid.NewString() + "/consultations",
		"/consultations/" + uuid.NewString(),
		"/routines/" + uuid.NewString() + "?from=2026-01-15T00:00:00Z&to=2026-01-16T00:00:00Z",
		"/appointments/" + uuid.NewString(),
	} {
		require.Equal(t, http.StatusForbidden, w.do(t, http.MethodGet, path, tokenA, "").Code, path)
	}
}

func TestRouter_TheOwnerReachesTheHandler(t *testing.T) {
	w := newWorld(t)
	tokenA := w.verifier.Token(t, w.clerkA)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, tokenA, rt.body)
			require.Equal(t, rt.ownerStatus, rec.Code, rec.Body.String())
		})
	}
}

func TestRouter_MalformedIDsFallThroughToTheHandlersOwn404(t *testing.T) {
	w := newWorld(t)
	tokenA := w.verifier.Token(t, w.clerkA)
	for _, path := range []string{"/accounts/not-a-uuid", "/accounts/not-a-uuid/consultations", "/accounts/not-a-uuid/appointments", "/children/not-a-uuid/consultations", "/consultations/not-a-uuid", "/routines/not-a-uuid", "/children/not-a-uuid/routines", "/appointments/not-a-uuid", "/children/not-a-uuid/appointments"} {
		require.Equal(t, http.StatusNotFound, w.do(t, http.MethodGet, path, tokenA, "").Code, path)
	}
}

// The reminder's "Tomada" action has no session by design; without a valid token it does nothing.
func TestRouter_TheReminderActionIsPublicButNeedsItsToken(t *testing.T) {
	w := newWorld(t)
	require.Equal(t, http.StatusBadRequest, w.do(t, http.MethodPost, "/reminders/actions/taken", "", `{}`).Code)
	rec := w.do(t, http.MethodPost, "/reminders/actions/taken", "", `{"token":"forged.token"}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Contains(t, rec.Body.String(), `"invalid_action_token"`)
}

// specs/085: the state of the dose of a reminder is public like «Tomada», with the same token and the same silent 403.
func TestRouter_TheReminderStatusIsPublicButNeedsItsToken(t *testing.T) {
	w := newWorld(t)
	require.Equal(t, http.StatusBadRequest, w.do(t, http.MethodPost, "/reminders/actions/status", "", `{}`).Code)
	rec := w.do(t, http.MethodPost, "/reminders/actions/status", "", `{"token":"forged.token"}`)
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Contains(t, rec.Body.String(), `"invalid_action_token"`)
	require.NotContains(t, rec.Body.String(), "forged.token", "the token never comes back")
}

func TestRouter_TheCatalogStaysPublic(t *testing.T) {
	w := newWorld(t)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/catalog/countries", "", "").Code)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/catalog/symptoms", "", "").Code)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/catalog/vaccines", "", "").Code)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, "/catalog/activity-types", "", "").Code)
}

// ---- Specs/032-compartir-con-familia: the matrix of roles over every route.

// ownRoutes are the person's own account (their notice, reminder settings and devices): never a family's.
// fullRoutes need the full level (the owner or a Tutor); every other protected route needs only Mark (see and mark).
var (
	ownRoutes = map[string]bool{"accept legal documents": true, "close legal notice": true, "own documents": true, "own document": true, "own document file": true, "save own document": true, "correct own document": true, "delete own document": true, "upload own document file": true, "remove own document upload": true, "get deletion": true, "request deletion": true, "cancel deletion": true, "export my data": true, "search own consultations": true, "own history options": true, "export own history": true, "consultation sharing": true, "own consultations": true, "create own consultation": true, "own overview": true, "own as-needed": true, "own appointments": true, "create own appointment": true, "get account": true, "accept disclaimer": true, "first use guide": true, "hidden children": true, "reminder settings": true, "register reminder device": true, "remove reminder device": true, "personal routines": true, "own illness log": true, "own illness chart": true, "write own illness log": true, "correct own illness log": true, "delete own illness log": true, "create personal routine": true, "personal routines notice": true, "get subscription": true, "subscribe": true, "cancel subscription": true}
	// cabinetRoutes: the family's medicine cabinet (specs/062), not for a Child-role member.
	// The family's directory of doctors (specs/099) is the adults' too.
	cabinetRoutes = map[string]bool{"list cabinet": true, "cabinet item": true, "cabinet photo": true, "list doctors": true, "doctor names": true, "get doctor": true}
	fullRoutes    = map[string]bool{"correct document": true, "delete document": true, "save document": true, "upload document file": true, "remove document upload": true, "correct child": true, "save child record": true, "add growth": true, "correct growth": true, "remove growth": true, "choose growth table": true, "add to cabinet": true, "edit cabinet item": true, "add doctor": true, "edit doctor": true, "delete doctor": true, "doctor names": true, "remove cabinet item": true, "delete routine": true, "add child": true, "create consultation": true, "edit consultation": true, "end treatment": true, "extend treatment": true, "create routine": true, "edit routine": true, "routine activity type": true, "pause routine": true, "resume routine": true, "finish routine": true, "create appointment": true, "create appointment of a child": true, "record vaccination": true, "correct vaccination": true, "delete vaccination": true, "save card photo": true, "delete card photo": true, "edit appointment": true, "create device link": true, "create doctor link": true, "remove device link": true, "choose device reminders": true, "mark appointment": true}
	// tutorRoutes need the owner or an active Tutor whatever the plan (specs/105 FR-024): a Caregiver gets 403, a lapsed family's Tutor does not.
	tutorRoutes   = map[string]bool{"list doctor links": true, "cut doctor link": true}
)

func (w *world) setOwnerPlan(t *testing.T, plan string) {
	t.Helper()
	_, err := w.pool.Exec(context.Background(), `UPDATE accounts SET plan = $2 WHERE id = $1`, w.accountA, plan)
	require.NoError(t, err)
}

// reaches is true when the request got past the access check to the handler (whatever the handler then answered).
func reaches(rec *httptest.ResponseRecorder) bool {
	return rec.Code != http.StatusUnauthorized && rec.Code != http.StatusForbidden
}

func TestRouter_ACaregiverSeesAndMarksButNothingMore(t *testing.T) {
	w := newWorld(t)
	token := w.verifier.Token(t, w.clerkCaregiver)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, token, rt.body)
			if ownRoutes[rt.name] || fullRoutes[rt.name] || tutorRoutes[rt.name] {
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				return
			}
			require.Equal(t, rt.ownerStatus, rec.Code, rec.Body.String())
		})
	}
}

// FR-024: with the owner's plan not paid, a Tutor keeps seeing and marking and nothing else.
func TestRouter_ATutorOfAFamilyThatIsNotPaidIsCappedAtMark(t *testing.T) {
	w := newWorld(t) // the owner is on the free plan
	token := w.verifier.Token(t, w.clerkTutor)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, token, rt.body)
			if ownRoutes[rt.name] || fullRoutes[rt.name] {
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				return
			}
			require.Equal(t, rt.ownerStatus, rec.Code, rec.Body.String())
		})
	}
}

func TestRouter_ATutorOfAPaidFamilyReachesWhatTheOwnerDoesButNotTheOwnersOwnAccount(t *testing.T) {
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	token := w.verifier.Token(t, w.clerkTutor)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, token, rt.body)
			if ownRoutes[rt.name] {
				require.Equal(t, http.StatusForbidden, rec.Code, "the owner's own notice, settings and devices are hers: "+rec.Body.String())
				return
			}
			require.True(t, reaches(rec), "%s -> %d %s", rt.name, rec.Code, rec.Body.String())
		})
	}
}

func TestRouter_AChildRoleMemberSeesAndMarksTheirChildAndNothingElse(t *testing.T) {
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	token := w.verifier.Token(t, w.clerkKid)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.do(t, rt.method, rt.path, token, rt.body)
			// The family's medicine cabinet (specs/062) is the adults': a Child-role member doesn't see it either.
			if ownRoutes[rt.name] || fullRoutes[rt.name] || tutorRoutes[rt.name] || cabinetRoutes[rt.name] {
				require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
				return
			}
			require.True(t, reaches(rec), "%s -> %d %s", rt.name, rec.Code, rec.Body.String())
		})
	}
}

// FR-028 / SC-007: someone who left or was removed gets 403 on everything, at once.
func TestRouter_APersonWhoWasRemovedGets403OnEveryRoute(t *testing.T) {
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	token := w.verifier.Token(t, w.clerkRemoved)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			require.Equal(t, http.StatusForbidden, w.do(t, rt.method, rt.path, token, rt.body).Code)
		})
	}
}

// The payment provider's notice has no session by design (specs/045): the provider's signature is the only thing it accepts.
func TestRouter_ThePaymentNoticeIsPublicButNeedsTheProvidersSignature(t *testing.T) {
	w := newWorld(t)

	// Without a signature, or with a wrong one: 401 and nothing is processed.
	require.Equal(t, http.StatusUnauthorized, w.do(t, http.MethodPost, "/payments/webhooks/mercadopago?type=subscription_preapproval&data.id=x", "", `{}`).Code)
	req := httptest.NewRequest(http.MethodPost, "/payments/webhooks/mercadopago?type=subscription_preapproval&data.id=x", bytes.NewBufferString(`{}`))
	req.Header.Set("x-signature", "ts="+fmt.Sprint(time.Now().UnixMilli())+",v1=deadbeef")
	req.Header.Set("x-request-id", "req-1")
	rec := httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusUnauthorized, rec.Code)

	// A properly signed notice about something unknown is accepted (and ignored).
	ts := fmt.Sprint(time.Now().UnixMilli())
	mac := hmac.New(sha256.New, []byte(paymentsSecret))
	mac.Write([]byte("id:x;request-id:req-1;ts:" + ts + ";"))
	req = httptest.NewRequest(http.MethodPost, "/payments/webhooks/mercadopago?type=subscription_preapproval&data.id=x", bytes.NewBufferString(`{}`))
	req.Header.Set("x-signature", "ts="+ts+",v1="+hex.EncodeToString(mac.Sum(nil)))
	req.Header.Set("x-request-id", "req-1")
	rec = httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
}

// The fake provider's helpers exist only with PAYMENTS_DRIVER=fake.
func TestRouter_TheFakeProvidersHelpersAreOnlyThereWithTheFakeDriver(t *testing.T) {
	w := newWorld(t)
	// The test world uses the fake: an unknown subscription is a 404 of the handler, not of the router.
	rec := w.do(t, http.MethodPost, "/payments/fake/nope/approve", "", "")
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.Contains(t, rec.Body.String(), "subscription_not_found")
}

// Specs/047: the phone of a child opens NOTHING of the parents' API. Its credential is not a session (another scheme), so every route
// that expects a Clerk session answers 401 to it, whoever's data it names; the routes of its own (/child-device) are tested in
// childdevice_router_test.go.
func TestRouter_AChildDeviceCredentialOpensNoParentRoute(t *testing.T) {
	w := newWorld(t)
	for _, rt := range w.routes() {
		t.Run(rt.name, func(t *testing.T) {
			rec := w.doDevice(t, rt.method, rt.path, w.deviceCredential, rt.body)
			require.Equal(t, http.StatusUnauthorized, rec.Code, rec.Body.String())
		})
	}
	for _, path := range []string{"/accounts/me", "/reminders/config", "/family"} {
		require.Equal(t, http.StatusUnauthorized, w.doDevice(t, http.MethodGet, path, w.deviceCredential, "").Code, path)
	}
	for _, post := range []string{"/accounts", "/family/invitations", "/family/leave"} {
		require.Equal(t, http.StatusUnauthorized, w.doDevice(t, http.MethodPost, post, w.deviceCredential, `{}`).Code, post)
	}
}

// The phone of a child opens its link without any session: public, the same 404 for every failure.
func TestRouter_TheChildDeviceLinkIsRedeemedWithoutASession(t *testing.T) {
	w := newWorld(t)
	rec := w.do(t, http.MethodPost, "/child-device/redeem", "", `{"token":"esto-no-es-una-ficha"}`)
	require.Equal(t, http.StatusNotFound, rec.Code)
	unknown, _, err := securetoken.NewToken()
	require.NoError(t, err)
	require.Equal(t, rec.Body.String(), w.do(t, http.MethodPost, "/child-device/redeem", "", `{"token":"`+unknown+`"}`).Body.String())
}

// The browser asks first (a preflight) before every DELETE, PATCH or PUT; a method the CORS list leaves out never reaches the API
// and the screen sees a failed request (the vaccination card's «Borrar» was the first DELETE the app made).
func TestRouter_CORSAllowsEveryMethodTheAppUses(t *testing.T) {
	w := newWorld(t)
	for _, method := range []string{"GET", "POST", "PATCH", "PUT", "DELETE"} {
		req := httptest.NewRequest(http.MethodOptions, "/children/"+w.childA.String()+"/vaccinations", nil)
		req.Header.Set("Origin", "http://localhost:5173")
		req.Header.Set("Access-Control-Request-Method", method)
		req.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
		rec := httptest.NewRecorder()
		w.router.ServeHTTP(rec, req)
		require.Contains(t, rec.Header().Get("Access-Control-Allow-Methods"), method, method)
		require.Equal(t, "http://localhost:5173", rec.Header().Get("Access-Control-Allow-Origin"), method)
	}
}

// The data export's file name travels in Content-Disposition; from another origin the browser only shows the headers CORS exposes.
func TestRouter_CORSExposesTheDownloadsFileName(t *testing.T) {
	w := newWorld(t)
	req := httptest.NewRequest(http.MethodGet, "/catalog/countries", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	rec := httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	require.Contains(t, rec.Header().Get("Access-Control-Expose-Headers"), "Content-Disposition")
}

// Specs/058: once tutor A shares their own consultations, a Tutor of the family sees them (Mark) and nothing more; a Caregiver
// and a Child-role member still see nothing of them.
func TestRouter_APersonsOwnConsultationsOnceShared(t *testing.T) {
	w := newWorld(t)
	_, err := w.pool.Exec(context.Background(), `INSERT INTO own_consultation_sharing (account_id, shared) VALUES ($1, true)`, w.accountA)
	require.NoError(t, err)
	sees := map[string]bool{"own documents": true, "own document": true, "own document file": true, "own consultations": true, "own overview": true, "own appointments": true, "search own consultations": true, "own history options": true, "own illness log": true, "own illness chart": true}
	creates := map[string]bool{"save own document": true, "correct own document": true, "delete own document": true, "upload own document file": true, "remove own document upload": true, "create own consultation": true, "create own appointment": true, "export own history": true, "write own illness log": true, "correct own illness log": true, "delete own illness log": true}
	for who, clerkID := range map[string]string{"tutor": w.clerkTutor, "caregiver": w.clerkCaregiver, "child member": w.clerkKid, "removed": w.clerkRemoved} {
		token := w.verifier.Token(t, clerkID)
		for _, rt := range w.routes() {
			if !sees[rt.name] && !creates[rt.name] {
				continue
			}
			rec := w.do(t, rt.method, rt.path, token, rt.body)
			if who == "tutor" && sees[rt.name] {
				require.Equal(t, rt.ownerStatus, rec.Code, "%s %s: %s", who, rt.name, rec.Body.String())
				continue
			}
			require.Equal(t, http.StatusForbidden, rec.Code, "%s %s: %s", who, rt.name, rec.Body.String())
		}
	}
}

// specs/105: the doctor opens the link without a session and without any authorization header; a Tutor's session does not matter to it.
func TestRouter_TheDoctorLinkOpensWithoutASession(t *testing.T) {
	w := newWorld(t)
	unknown, _, err := securetoken.NewToken()
	require.NoError(t, err)
	for _, body := range []string{`{"token":"esto-no-es-una-ficha"}`, `{"token":"` + unknown + `"}`, ``} {
		rec := w.do(t, http.MethodPost, "/doctor-links/view", "", body)
		require.Equal(t, http.StatusNotFound, rec.Code, body)
		require.Contains(t, rec.Body.String(), `"link_unavailable"`)
		require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	}
	// An authorization header is not needed, and one that is not valid changes nothing.
	rec := w.do(t, http.MethodPost, "/doctor-links/view", "not-a-real-jwt", `{"token":"`+unknown+`"}`)
	require.Equal(t, http.StatusNotFound, rec.Code)
}

// specs/105: a second Tutor of the family sees and cuts the links the first one made; nobody can edit a link (there is no such route).
func TestRouter_ATutorSeesAndCutsTheLinksOfAnotherTutorAndNoLinkIsEdited(t *testing.T) {
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	owner := w.verifier.Token(t, w.clerkA)
	tutor := w.verifier.Token(t, w.clerkTutor)
	path := "/children/" + w.childA.String() + "/doctor-links"

	made := w.do(t, http.MethodPost, path, owner, `{"sections":["record"],"validity":"7d"}`)
	require.Equal(t, http.StatusCreated, made.Code, made.Body.String())
	var body struct {
		Link struct {
			ID string `json:"id"`
		} `json:"link"`
	}
	require.NoError(t, json.Unmarshal(made.Body.Bytes(), &body))

	list := w.do(t, http.MethodGet, path, tutor, "")
	require.Equal(t, http.StatusOK, list.Code)
	require.Contains(t, list.Body.String(), body.Link.ID)
	require.Equal(t, http.StatusOK, w.do(t, http.MethodPost, path+"/"+body.Link.ID+"/revoke", tutor, "").Code)

	one := path + "/" + body.Link.ID
	for _, method := range []string{http.MethodPatch, http.MethodPut, http.MethodDelete} {
		for _, target := range []string{one, path, one + "/revoke"} {
			code := w.do(t, method, target, owner, `{}`).Code
			require.Contains(t, []int{http.StatusNotFound, http.StatusMethodNotAllowed}, code, method+" "+target)
		}
	}
}

// specs/105 FR-024: a Tutor of a family that stopped paying still sees the list and cuts a link (creating one needs the plan and
// the full access); a Caregiver and a Child-role member get a 403 on all three.
func TestRouter_ATutorOfALapsedFamilyStillListsAndCutsLinks(t *testing.T) {
	w := newWorld(t)
	w.setOwnerPlan(t, "paid")
	owner := w.verifier.Token(t, w.clerkA)
	tutor := w.verifier.Token(t, w.clerkTutor)
	path := "/children/" + w.childA.String() + "/doctor-links"
	made := w.do(t, http.MethodPost, path, owner, `{"sections":["record"],"validity":"7d"}`)
	require.Equal(t, http.StatusCreated, made.Code, made.Body.String())
	var body struct {
		Link struct {
			ID string `json:"id"`
		} `json:"link"`
	}
	require.NoError(t, json.Unmarshal(made.Body.Bytes(), &body))

	w.setOwnerPlan(t, "free")
	require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, path, tutor, "").Code)
	require.Equal(t, http.StatusForbidden, w.do(t, http.MethodPost, path, tutor, `{"sections":["record"],"validity":"7d"}`).Code, "creating needs the full access")
	for who, clerkID := range map[string]string{"caregiver": w.clerkCaregiver, "child member": w.clerkKid} {
		token := w.verifier.Token(t, clerkID)
		require.Equal(t, http.StatusForbidden, w.do(t, http.MethodGet, path, token, "").Code, who+" lists")
		require.Equal(t, http.StatusForbidden, w.do(t, http.MethodPost, path+"/"+body.Link.ID+"/revoke", token, "").Code, who+" cuts")
	}
	require.Equal(t, http.StatusOK, w.do(t, http.MethodPost, path+"/"+body.Link.ID+"/revoke", tutor, "").Code)
}

// specs/111: the texts are read before there is an account, so before there is a session.
func TestRouter_TheLegalTextsArePublic(t *testing.T) {
	w := newWorld(t)
	for _, path := range []string{"/legal/current", "/legal/documents/terms", "/legal/documents/privacy"} {
		require.Equal(t, http.StatusOK, w.do(t, http.MethodGet, path, "", "").Code, path)
	}
}
