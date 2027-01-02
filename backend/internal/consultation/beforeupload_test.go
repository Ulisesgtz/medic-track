package consultation_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func requireNoUpload(t *testing.T, w *bucketWorld, uploads int, err error, reason string) {
	t.Helper()
	var limit *consultation.PlanLimitError
	require.ErrorAs(t, err, &limit)
	require.Equal(t, reason, limit.Reason)
	require.Equal(t, uploads, w.objects(t), "nothing went to the bucket")
}

// specs/114: what the plan refuses is refused before the photo goes to the bucket, and before the photo cap is looked at.
func TestBucket_ThePlanIsAskedBeforeUploading(t *testing.T) {
	w := newBucketWorld(t)
	free := createFreeTestChild(t, w.pool)
	var account uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, free).Scan(&account))
	create := func(recordOnly bool) error {
		in := consultationInput()
		in.Photo, in.RecordOnly, in.ConsultDate = realPhoto(1), recordOnly, time.Now()
		if recordOnly {
			in.Medications[0].StartTime = nil
		}
		_, err := w.svc.CreateConsultation(context.Background(), free, in)
		return err
	}

	requireNoUpload(t, w, 0, create(true), consultation.PlanLimitRecordOnly)
	require.NoError(t, create(false))
	requireNoUpload(t, w, 1, create(false), consultation.PlanLimitActiveTreatment)

	own := consultationInput()
	own.Photo = realPhoto(2)
	_, err := w.svc.CreateOwnConsultation(context.Background(), account, own)
	requireNoUpload(t, w, 1, err, consultation.PlanLimitOwnConsultations)

	// With the account also full of photos, the answer is still the plan's, as before specs/114.
	fillPhotos(t, w.pool, free, consultation.MaxPhotosPerAccount)
	requireNoUpload(t, w, 1, create(false), consultation.PlanLimitActiveTreatment)
	_, err = w.svc.CreateOwnConsultation(context.Background(), account, own)
	requireNoUpload(t, w, 1, err, consultation.PlanLimitOwnConsultations)
}

// specs/114: an edit of an old version is the 409 without uploading its photo.
func TestBucket_AStaleEditUploadsNothing(t *testing.T) {
	w := newBucketWorld(t)
	saved, err := w.create(t, realPhoto(4))
	require.NoError(t, err)
	got, err := w.repo.GetByID(context.Background(), saved.ID)
	require.NoError(t, err)
	in := inputOf(got)
	in.Photo = realPhoto(5)
	in.ExpectedVersion = in.ExpectedVersion.Add(-time.Minute)

	_, err = w.svc.UpdateConsultation(context.Background(), saved.ID, in, uuid.New())
	require.ErrorIs(t, err, consultation.ErrEditConflict)
	require.Equal(t, 1, w.objects(t))
}

// gets counts what is downloaded from the bucket.
type gets struct {
	*objectstore.MemoryStore
	n int
}

func (g *gets) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	g.n++
	return g.MemoryStore.Get(ctx, key)
}

// specs/114: ending and extending a treatment answer one medication: the prescription photo is not read for it.
func TestBucket_EndingAndExtendingDoNotReadThePhoto(t *testing.T) {
	pool := testPool(t)
	store := &gets{MemoryStore: objectstore.NewMemoryStore()}
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	repo := consultation.NewRepository(pool).WithPhotos(photos.NewService(store, pool, []*age.X25519Identity{key}))
	svc := consultation.NewService(repo)
	in := consultationInput()
	in.Photo = realPhoto(9)
	in.ConsultDate = time.Now().AddDate(0, 0, -2) // doses behind (to extend) and ahead (to end)
	saved, err := svc.CreateConsultation(context.Background(), createTestChild(t, pool), in)
	require.NoError(t, err)
	med := saved.Medications[0].ID

	_, err = repo.ExtendTreatment(context.Background(), saved.ID, med, 1)
	require.NoError(t, err)
	_, err = repo.EndTreatment(context.Background(), saved.ID, med)
	require.NoError(t, err)
	require.Zero(t, store.n)
}

// specs/114: only the routes that carry a photo take a large body.
func TestSmallRoutesRefuseALargeBody(t *testing.T) {
	pool := testPool(t)
	h := consultation.NewHandler(consultation.NewService(consultation.NewRepository(pool)), httpx.NewResponder(&logCapture{}))
	r := chi.NewRouter()
	r.Patch("/consultations/{consultationId}/doses/{doseId}", h.UpdateDose)
	r.Post("/children/{childId}/consultations/search", h.SearchConsultations)
	r.Post("/accounts/{accountId}/consultations/search", h.SearchOwnConsultations)
	large := func(start string) string { return start + `"padding":"` + strings.Repeat("a", 100<<10) + `"}` }
	id := uuid.NewString()
	for _, req := range []struct{ method, path, body string }{
		{http.MethodPatch, "/consultations/" + id + "/doses/" + id, large(`{"taken":true,`)},
		{http.MethodPost, "/children/" + id + "/consultations/search", large(`{`)},
		{http.MethodPost, "/accounts/" + id + "/consultations/search", large(`{`)},
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(req.method, req.path, strings.NewReader(req.body)))
		require.Equal(t, http.StatusBadRequest, rec.Code, req.path)
		require.Contains(t, rec.Body.String(), "Malformed JSON body", req.path)
	}
}
