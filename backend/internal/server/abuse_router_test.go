package server_test

import (
	"context"
	"encoding/base64"
	"net/http"
	"os"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/authmw"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
	"github.com/Ulisesgtz/medic-track/backend/internal/clienterror"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/ops"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/ratelimit"
	"github.com/Ulisesgtz/medic-track/backend/internal/server"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

func markUpload(next http.Handler) http.Handler   { return next }
func markDownload(next http.Handler) http.Handler { return next }
func markExport(next http.Handler) http.Handler   { return next }

// silent is a reporter that keeps quiet.
type silent struct{}

func (silent) Report(string, string, *uuid.UUID) {}
func (silent) Recovered(string)                  {}

// routesWithoutFiles are the routes that neither receive nor deliver a photo or a file.
const routesWithoutFiles = `
DELETE /accounts/{accountId}/document-uploads/{uploadId}
DELETE /accounts/{accountId}/documents/{documentId}
DELETE /accounts/{accountId}/illness-log/{entryId}
DELETE /accounts/{accountId}/medicine-cabinet/{itemId}
DELETE /children/{childId}/document-uploads/{uploadId}
DELETE /children/{childId}/documents/{documentId}
DELETE /children/{childId}/growth-measurements/{measurementId}
DELETE /children/{childId}/illness-log/{entryId}
DELETE /children/{childId}/vaccinations/{vaccinationId}
DELETE /children/{childId}/vaccine-card-photos/{photoId}
DELETE /consultations/{consultationId}/medications/{medicationId}/given/{givenId}
DELETE /doctors/{doctorId}
DELETE /routines/{routineId}
GET /accounts/me
GET /accounts/{accountId}
GET /accounts/{accountId}/appointments
GET /accounts/{accountId}/as-needed
GET /accounts/{accountId}/consultations
GET /accounts/{accountId}/deletion
GET /accounts/{accountId}/doctors
GET /accounts/{accountId}/doctors/unlinked-names
GET /accounts/{accountId}/documents
GET /accounts/{accountId}/documents/{documentId}
GET /accounts/{accountId}/history-options
GET /accounts/{accountId}/illness-log
GET /accounts/{accountId}/illness-log/chart
GET /accounts/{accountId}/medicine-cabinet
GET /accounts/{accountId}/medicine-cabinet/{itemId}
GET /accounts/{accountId}/overview
GET /accounts/{accountId}/routines
GET /accounts/{accountId}/subscription
GET /appointments/{appointmentId}
GET /catalog/activity-types
GET /catalog/countries
GET /catalog/countries/{countryCode}/states
GET /catalog/symptoms
GET /catalog/vaccines
GET /child-device/children/{childId}/overview
GET /child-device/children/{childId}/routines
GET /child-device/me
GET /child-device/reminders/config
GET /children/{childId}/appointments
GET /children/{childId}/as-needed
GET /children/{childId}/consultations
GET /children/{childId}/device-links
GET /children/{childId}/doctor-links
GET /children/{childId}/documents
GET /children/{childId}/documents/{documentId}
GET /children/{childId}/growth-chart
GET /children/{childId}/growth-measurements
GET /children/{childId}/history-options
GET /children/{childId}/illness-log
GET /children/{childId}/illness-log/chart
GET /children/{childId}/overview
GET /children/{childId}/record
GET /children/{childId}/routines
GET /children/{childId}/vaccinations
GET /children/{childId}/vaccine-card-photos
GET /consultations/{consultationId}/appointment
GET /doctors/{doctorId}
GET /family
GET /family/merge-options
GET /legal/current
GET /legal/documents/{document}
GET /ops/error-logs
GET /ops/error-logs/summary
GET /reminders/config
GET /routines/{routineId}
PATCH /accounts/{accountId}/reminder-settings
PATCH /appointments/{appointmentId}
PATCH /child-device/consultations/{consultationId}/doses/{doseId}
PATCH /child-device/routines/{routineId}/doses/{doseId}
PATCH /children/{childId}/device-links/{linkId}
PATCH /children/{childId}/vaccinations/{vaccinationId}
PATCH /consultations/{consultationId}/doses/{doseId}
PATCH /consultations/{consultationId}/medications/{medicationId}/given/{givenId}
PATCH /routines/{routineId}
PATCH /routines/{routineId}/doses/{doseId}
POST /accounts
POST /accounts/{accountId}/appointments
POST /accounts/{accountId}/children
POST /accounts/{accountId}/consultations/search
POST /accounts/{accountId}/deletion
POST /accounts/{accountId}/deletion/cancel
POST /accounts/{accountId}/disclaimer-acceptance
POST /accounts/{accountId}/doctors
POST /accounts/{accountId}/documents
POST /accounts/{accountId}/export
POST /accounts/{accountId}/illness-log
POST /accounts/{accountId}/legal-acceptance
POST /accounts/{accountId}/reminder-devices
POST /accounts/{accountId}/reminder-devices/remove
POST /accounts/{accountId}/routines
POST /accounts/{accountId}/routines/notice-seen
POST /accounts/{accountId}/subscription
POST /accounts/{accountId}/subscription/cancel
POST /appointments/{appointmentId}/status
POST /child-device/redeem
POST /child-device/reminder-devices
POST /child-device/reminder-devices/remove
POST /child-device/rotate
POST /child-device/routines/{routineId}/done
POST /children/{childId}/appointments
POST /children/{childId}/consultations/search
POST /children/{childId}/device-links
POST /children/{childId}/device-links/{linkId}/revoke
POST /children/{childId}/doctor-links
POST /children/{childId}/doctor-links/{linkId}/revoke
POST /children/{childId}/documents
POST /children/{childId}/export
POST /children/{childId}/growth-measurements
POST /children/{childId}/illness-log
POST /children/{childId}/routines
POST /children/{childId}/vaccinations
POST /client-errors
POST /consultations/{consultationId}/appointments
POST /consultations/{consultationId}/medications/{medicationId}/end
POST /consultations/{consultationId}/medications/{medicationId}/extend
POST /consultations/{consultationId}/medications/{medicationId}/given
POST /doctor-links/view
POST /family/invitations
POST /family/invitations/accept
POST /family/invitations/decline
POST /family/invitations/preview
POST /family/invitations/{invitationId}/cancel
POST /family/invitations/{invitationId}/resend
POST /family/leave
POST /family/members/{memberId}/remove
POST /family/merges
POST /family/merges/preview
POST /payments/fake/{subscriptionId}/{action}
POST /payments/webhooks/mercadopago
POST /photos/fake-storage/{state}
POST /reminders/actions/status
POST /reminders/actions/taken
POST /routines/{routineId}/done
POST /routines/{routineId}/finish
POST /routines/{routineId}/pause
POST /routines/{routineId}/resume
PUT /accounts/{accountId}/consultation-sharing
PUT /accounts/{accountId}/documents/{documentId}
PUT /accounts/{accountId}/first-use-guide
PUT /accounts/{accountId}/hidden-children
PUT /accounts/{accountId}/illness-log/{entryId}
PUT /accounts/{accountId}/legal-notice
PUT /appointments/{appointmentId}/my-reminders
PUT /children/{childId}
PUT /children/{childId}/documents/{documentId}
PUT /children/{childId}/growth-measurements/{measurementId}
PUT /children/{childId}/growth-reference
PUT /children/{childId}/illness-log/{entryId}
PUT /children/{childId}/record
PUT /consultations/{consultationId}/my-reminders
PUT /doctors/{doctorId}
PUT /routines/{routineId}/activity-type
PUT /routines/{routineId}/my-reminders
`

// specs/114: every route that receives or delivers a photo or a file carries its limit. Every route of the router has to be
// in one of these lists, so a new one fails here until somebody says which limit it needs (or that it moves no file).
func TestRouter_EveryFileRouteHasItsLimit(t *testing.T) {
	want := map[string]string{
		"POST /children/{childId}/consultations":                          "upload",
		"POST /accounts/{accountId}/consultations":                        "upload",
		"PUT /consultations/{consultationId}":                             "upload",
		"POST /accounts/{accountId}/medicine-cabinet":                     "upload",
		"PUT /accounts/{accountId}/medicine-cabinet/{itemId}":             "upload",
		"POST /children/{childId}/vaccine-card-photos":                    "upload",
		"POST /children/{childId}/document-uploads":                       "upload",
		"POST /accounts/{accountId}/document-uploads":                     "upload",
		"GET /consultations/{consultationId}":                             "download",
		"GET /consultations/{consultationId}/photo":                       "download",
		"GET /accounts/{accountId}/medicine-cabinet/{itemId}/photo":       "download",
		"GET /children/{childId}/vaccine-card-photos/{photoId}":           "download",
		"GET /children/{childId}/documents/{documentId}/files/{fileId}":   "download",
		"GET /accounts/{accountId}/documents/{documentId}/files/{fileId}": "download",
		"POST /accounts/{accountId}/data-export":                          "export",
		"POST /family/children-export":                                    "export",
	}
	responder := httpx.NewResponder(noopRecorder{})
	w := newWorld(t, func(d *server.Deps) {
		d.UploadLimit, d.DownloadLimit, d.ExportLimit = markUpload, markDownload, markExport
		d.ClientErrors = clienterror.NewHandler(responder, nil)
		d.Ops, d.OpsKey = ops.NewHandler(nil, responder), "key"
		d.PhotoStorageTest = photos.NewMemoryControl(objectstore.NewMemoryStore(), responder)
	})
	marks := map[uintptr]string{
		reflect.ValueOf(markUpload).Pointer():   "upload",
		reflect.ValueOf(markDownload).Pointer(): "download",
		reflect.ValueOf(markExport).Pointer():   "export",
	}
	got := map[string]string{}
	var without []string
	require.NoError(t, chi.Walk(w.router.(*chi.Mux), func(method, route string, _ http.Handler, mws ...func(http.Handler) http.Handler) error {
		var found []string
		for _, m := range mws {
			if name, ok := marks[reflect.ValueOf(m).Pointer()]; ok {
				found = append(found, name)
			}
		}
		if len(found) == 0 {
			without = append(without, method+" "+route)
		} else {
			got[method+" "+route] = strings.Join(found, "+")
		}
		return nil
	}))
	require.Equal(t, want, got)
	sort.Strings(without)
	expected := strings.Split(strings.TrimSpace(routesWithoutFiles), "\n")
	sort.Strings(expected)
	require.Equal(t, expected, without, "a new route: give it its file limit in router.go, or add it to routesWithoutFiles")
}

// specs/114: the limits follow the person of the session, not the address; and they come after the access guard.
func TestRouter_LimitsEachPersonOnTheFileRoutes(t *testing.T) {
	responder := httpx.NewResponder(noopRecorder{})
	per := func(n int) func(http.Handler) http.Handler {
		return ratelimit.PerPerson(responder, authmw.ClerkUserIDFromContext, n, 0)
	}
	w := newWorld(t, func(d *server.Deps) {
		d.UploadLimit, d.DownloadLimit, d.ExportLimit = per(2), per(2), per(1)
	})
	w.setOwnerPlan(t, "paid") // a Tutor writes only in a paid family
	owner, tutor, stranger := w.verifier.Token(t, w.clerkA), w.verifier.Token(t, w.clerkTutor), w.verifier.Token(t, w.clerkB)
	status := func(method, path, token string) int {
		return w.do(t, method, path, token, `{}`).Code
	}
	upload := "/children/" + w.childA.String() + "/vaccine-card-photos"
	for i := 0; i < 3; i++ {
		require.Equal(t, http.StatusForbidden, status(http.MethodPost, upload, stranger), "the guard answers first")
	}
	require.Equal(t, http.StatusBadRequest, status(http.MethodPost, upload, owner))
	require.Equal(t, http.StatusBadRequest, status(http.MethodPost, upload, owner))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, upload, owner))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, "/children/"+w.childA.String()+"/consultations", owner), "one count for every upload route")
	require.Equal(t, http.StatusBadRequest, status(http.MethodPost, upload, tutor), "another person on the same address")

	download := "/consultations/" + w.consultationA.String()
	require.Equal(t, http.StatusOK, status(http.MethodGet, download, owner))
	require.Equal(t, http.StatusOK, status(http.MethodGet, download, owner))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodGet, download, owner))
	require.Equal(t, http.StatusOK, status(http.MethodGet, download, tutor))

	export := "/accounts/" + w.accountA.String() + "/data-export"
	require.Equal(t, http.StatusOK, status(http.MethodPost, export, owner))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, export, owner))
	require.Equal(t, http.StatusTooManyRequests, status(http.MethodPost, "/family/children-export", owner), "the two routes share the count")
	require.NotEqual(t, http.StatusTooManyRequests, status(http.MethodPost, "/family/children-export", tutor))
}

type chanRecorder chan *errorlog.Entry

func (c chanRecorder) Create(_ context.Context, e *errorlog.Entry) error { c <- e; return nil }

// specs/114: with the daily cap reached every upload route answers the photo storage's 503, writes nothing and leaves
// nothing in error_logs; a bucket that is really down is still logged.
func TestRouter_TheDailyCapAnswers503WithoutLoggingIt(t *testing.T) {
	logged := make(chanRecorder, 100)
	responder := httpx.NewResponder(logged)
	identity, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	store := objectstore.NewMemoryStore()
	var svc *photos.Service
	pool, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	w := newWorld(t, func(d *server.Deps) {
		svc = photos.NewService(store, pool, []*age.X25519Identity{identity}).WithDailyLimit(1, silent{})
		d.Consultation = consultation.NewHandler(consultation.NewService(consultation.NewRepository(pool).WithPhotos(svc)), responder)
		d.Cabinet = cabinet.NewHandler(cabinet.NewService(cabinet.NewRepository(pool).WithPhotos(svc)), responder)
		d.Vaccination = vaccination.NewHandler(vaccination.NewService(vaccination.NewRepository(pool).WithPhotos(svc)), responder)
		d.Documents = documents.NewHandler(documents.NewService(documents.NewRepository(pool).WithPhotos(svc)), responder)
	})
	w.setOwnerPlan(t, "paid")
	owner := w.verifier.Token(t, w.clerkA)
	jpg := base64.StdEncoding.EncodeToString([]byte{0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3})
	consultationBody := `{"doctorName":"Dra. López","consultDate":"` + time.Now().Format("2006-01-02") +
		`","photoBase64":"` + jpg + `","recordOnly":true,"medications":[{"name":"Paracetamol","frequencyHours":8,"durationDays":1}]}`
	child := "/children/" + w.childA.String()
	var version time.Time // the edit has to be of the version in force, or it is a 409 before the bucket
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT coalesce(edited_at, created_at) FROM consultations WHERE id = $1`, w.consultationA).Scan(&version))
	uploads := []struct{ method, path, body string }{
		{http.MethodPost, child + "/consultations", consultationBody},
		{http.MethodPost, child + "/vaccine-card-photos", `{"photoBase64":"` + jpg + `"}`},
		{http.MethodPost, "/accounts/" + w.accountA.String() + "/medicine-cabinet", `{"name":"Jarabe","photoBase64":"` + jpg + `"}`},
		{http.MethodPost, child + "/document-uploads", `{"dataBase64":"` + jpg + `","kind":"photo","name":"a.jpg"}`},
		{http.MethodPut, "/consultations/" + w.consultationA.String(), `{"expectedVersion":"` + version.Format(time.RFC3339Nano) + `",` + consultationBody[1:]},
	}
	count := func() (n int) {
		require.NoError(t, w.pool.QueryRow(context.Background(), `
			SELECT (SELECT count(*) FROM consultations WHERE account_id = $1) + (SELECT count(*) FROM vaccine_card_photos WHERE account_id = $1)
			     + (SELECT count(*) FROM medicine_cabinet_items WHERE account_id = $1)`, w.accountA).Scan(&n))
		return n
	}
	before := count()
	for _, u := range uploads {
		rec := w.do(t, u.method, u.path, owner, u.body)
		require.Equal(t, http.StatusServiceUnavailable, rec.Code, "%s: %s", u.path, rec.Body.String())
		require.Contains(t, rec.Body.String(), "photo_storage_unavailable", u.path)
	}
	require.Equal(t, before, count())
	list, err := store.List(context.Background(), photos.ObjectPrefix)
	require.NoError(t, err)
	require.Empty(t, list)
	select {
	case e := <-logged:
		t.Fatalf("the daily cap wrote to error_logs: %s %s", e.Endpoint, e.Message)
	case <-time.After(300 * time.Millisecond):
	}

	// A bucket that is really down keeps being logged.
	svc.WithDailyLimit(1<<20, silent{})
	store.SetDown(true)
	require.Equal(t, http.StatusServiceUnavailable, w.do(t, uploads[1].method, uploads[1].path, owner, uploads[1].body).Code)
	select {
	case <-logged:
	case <-time.After(2 * time.Second):
		t.Fatal("a storage failure was not logged")
	}
}
