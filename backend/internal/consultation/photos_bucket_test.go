package consultation_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"filippo.io/age"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// specs/084: the prescription photo lives encrypted in the bucket when it is configured. The database keeps only its reference.

// realPhoto has a JPEG signature (the bucket only takes what imagecheck recognises).
func realPhoto(fill byte) []byte {
	return append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, []byte(strings.Repeat(string([]byte{fill}), 40))...)
}

type bucketWorld struct {
	pool  *pgxpool.Pool
	store *objectstore.MemoryStore
	svc   *consultation.Service
	repo  *consultation.Repository
	child uuid.UUID
}

func newBucketWorld(t *testing.T) *bucketWorld {
	t.Helper()
	pool := testPool(t)
	store := objectstore.NewMemoryStore()
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	repo := consultation.NewRepository(pool).WithPhotos(photos.NewService(store, pool, []*age.X25519Identity{key}))
	t.Cleanup(func() {
		// Only the objects this test's own store holds: a global filter would erase what other packages just queued.
		list, _ := store.List(context.Background(), "p/")
		keys := make([]string, len(list))
		for i, o := range list {
			keys[i] = o.Key
		}
		_, _ = pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = ANY($1)`, keys)
	})
	return &bucketWorld{pool: pool, store: store, svc: consultation.NewService(repo), repo: repo, child: createTestChild(t, pool)}
}

func (w *bucketWorld) row(t *testing.T, id uuid.UUID) (object *string, size *int, kind *string, bytes int) {
	t.Helper()
	require.NoError(t, w.pool.QueryRow(context.Background(),
		`SELECT photo_object, photo_size, photo_type, octet_length(photo) FROM consultations WHERE id = $1`, id).Scan(&object, &size, &kind, &bytes))
	return
}

func (w *bucketWorld) create(t *testing.T, photo []byte) (*consultation.Consultation, error) {
	in := consultationInput()
	in.Photo = photo
	return w.svc.CreateConsultation(context.Background(), w.child, in)
}

func queuedKey(t *testing.T, pool *pgxpool.Pool, key string) bool {
	t.Helper()
	var n int
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT count(*) FROM photo_object_deletions WHERE object_key = $1`, key).Scan(&n))
	return n == 1
}

func TestBucket_ASavedPhotoLivesEncryptedAndComesBackTheSame(t *testing.T) {
	w := newBucketWorld(t)
	img := realPhoto(7)
	saved, err := w.create(t, img)
	require.NoError(t, err)

	object, size, kind, bytes := w.row(t, saved.ID)
	require.NotNil(t, object)
	require.Regexp(t, `^p/[0-9a-f-]{36}$`, *object)
	require.Equal(t, len(img), *size)
	require.Equal(t, "jpeg", *kind)
	require.Equal(t, 0, bytes, "the database holds no bytes of the photo")
	sealed, ok := w.store.Bytes(*object)
	require.True(t, ok)
	require.NotContains(t, string(sealed), string(img[4:24]))

	got, err := w.svc.GetConsultation(context.Background(), saved.ID)
	require.NoError(t, err)
	require.Equal(t, img, got.Photo)
	require.False(t, got.PhotoUnavailable)
	photo, err := w.svc.Photo(context.Background(), saved.ID)
	require.NoError(t, err)
	require.Equal(t, img, photo)
}

func TestBucket_StorageDownSavesNothingAndSaysSo(t *testing.T) {
	w := newBucketWorld(t)
	w.store.SetDown(true)

	_, err := w.create(t, realPhoto(1))
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	require.Equal(t, 0, countConsultations(t, w.pool, w.child), "nothing was saved")
}

func TestBucket_TheTransactionFailingAfterTheUploadQueuesTheObject(t *testing.T) {
	w := newBucketWorld(t)
	in := consultationInput("no_such_symptom") // found out inside the transaction
	in.Photo = realPhoto(2)

	_, err := w.svc.CreateConsultation(context.Background(), w.child, in)
	require.ErrorIs(t, err, consultation.ErrSymptomNotAvailable)

	list, _ := w.store.List(context.Background(), "p/")
	require.Len(t, list, 1, "it was uploaded before the transaction")
	require.True(t, queuedKey(t, w.pool, list[0].Key), "and queued for deletion")
}

func TestBucket_APhotoThatIsNotAnImageIsAValidationError(t *testing.T) {
	w := newBucketWorld(t)
	_, err := w.create(t, samplePhoto())
	var verrs consultation.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	require.Equal(t, "photoBase64", verrs[0].Field)
	list, _ := w.store.List(context.Background(), "")
	require.Empty(t, list)
}

func TestBucket_TheCapCountsPhotosInTheBucketToo(t *testing.T) {
	w := newBucketWorld(t)
	for i := 0; i < 2; i++ {
		_, err := w.create(t, realPhoto(byte(i)))
		require.NoError(t, err)
	}
	var kept int
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT count(*) FROM consultations WHERE account_id = (SELECT account_id FROM children WHERE id = $1) AND `+photos.HasPhotoSQL(""), w.child).Scan(&kept))
	require.Equal(t, 2, kept)
}

func TestBucket_AnUnreachablePhotoLeavesTheDetailWithoutIt(t *testing.T) {
	w := newBucketWorld(t)
	saved, err := w.create(t, realPhoto(3))
	require.NoError(t, err)

	w.store.SetDown(true)
	got, err := w.svc.GetConsultation(context.Background(), saved.ID)
	require.NoError(t, err, "the consultation still opens")
	require.True(t, got.PhotoUnavailable)
	require.Empty(t, got.Photo)

	_, err = w.svc.Photo(context.Background(), saved.ID)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)

	h := consultation.NewHandler(w.svc, httpx.NewResponder(&logCapture{}))
	r := chi.NewRouter()
	r.Get("/consultations/{consultationId}", h.GetConsultation)
	r.Get("/consultations/{consultationId}/photo", h.GetPhoto)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/consultations/"+saved.ID.String(), nil))
	require.Equal(t, http.StatusOK, rec.Code)
	var detail map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &detail))
	require.Equal(t, true, detail["photoUnavailable"])
	require.Equal(t, "", detail["photoBase64"])

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/consultations/"+saved.ID.String()+"/photo", nil))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "photo_storage_unavailable")

	w.store.SetDown(false)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/consultations/"+saved.ID.String(), nil))
	require.NotContains(t, rec.Body.String(), "photoUnavailable", "the field only shows when it is true")
	var ok map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &ok))
	require.Equal(t, base64.StdEncoding.EncodeToString(realPhoto(3)), ok["photoBase64"])
}

func TestBucket_EditingWithANewPhotoQueuesTheOldObject(t *testing.T) {
	w := newBucketWorld(t)
	saved, err := w.create(t, realPhoto(4))
	require.NoError(t, err)
	oldObject, _, _, _ := w.row(t, saved.ID)

	got, err := w.repo.GetByID(context.Background(), saved.ID)
	require.NoError(t, err)
	in := inputOf(got)
	in.Photo = realPhoto(5)
	var editor uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, w.child).Scan(&editor))
	updated, err := w.svc.UpdateConsultation(context.Background(), saved.ID, in, editor)
	require.NoError(t, err)
	require.Equal(t, realPhoto(5), updated.Photo)

	newObject, _, _, bytes := w.row(t, saved.ID)
	require.NotEqual(t, *oldObject, *newObject)
	require.Equal(t, 0, bytes)
	require.True(t, queuedKey(t, w.pool, *oldObject), "the replaced object is queued in the same transaction")
	require.False(t, queuedKey(t, w.pool, *newObject))

	// Editing without a photo keeps the one it has.
	again := inputOf(updated)
	again.ExpectedVersion = versionOf(updated)
	kept, err := w.svc.UpdateConsultation(context.Background(), saved.ID, again, editor)
	require.NoError(t, err)
	require.Equal(t, realPhoto(5), kept.Photo)
	stillObject, _, _, _ := w.row(t, saved.ID)
	require.Equal(t, *newObject, *stillObject)
}

func TestBucket_EditingWhenTheStorageIsDownChangesNothing(t *testing.T) {
	w := newBucketWorld(t)
	saved, err := w.create(t, realPhoto(4))
	require.NoError(t, err)
	got, err := w.repo.GetByID(context.Background(), saved.ID)
	require.NoError(t, err)
	in := inputOf(got)
	in.DoctorName = "Otro doctor"
	in.Photo = realPhoto(6)
	var editor uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, w.child).Scan(&editor))

	w.store.SetDown(true)
	_, err = w.svc.UpdateConsultation(context.Background(), saved.ID, in, editor)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	w.store.SetDown(false)
	after, err := w.repo.GetByID(context.Background(), saved.ID)
	require.NoError(t, err)
	require.Equal(t, "Dra. López", after.DoctorName)
}

func TestBucket_AMovedPhotoIsServedAndTheOldBytesStillWorkWithoutTheBucket(t *testing.T) {
	w := newBucketWorld(t)
	// A consultation from before the bucket: its bytes are in the database.
	legacy := consultation.NewService(consultation.NewRepository(w.pool))
	in := consultationInput()
	saved, err := legacy.CreateConsultation(context.Background(), w.child, in)
	require.NoError(t, err)

	got, err := w.svc.GetConsultation(context.Background(), saved.ID)
	require.NoError(t, err)
	require.Equal(t, samplePhoto(), got.Photo, "read from the bytea while the move is pending")
	object, _, _, bytes := w.row(t, saved.ID)
	require.Nil(t, object)
	require.Equal(t, len(samplePhoto()), bytes)
}

func TestBucket_TheCreateHandlerAnswers503AndSavesNothing(t *testing.T) {
	w := newBucketWorld(t)
	logs := &logCapture{}
	h := consultation.NewHandler(w.svc, httpx.NewResponder(logs))
	r := chi.NewRouter()
	r.Post("/children/{childId}/consultations", h.CreateConsultation)
	body := func() *strings.Reader {
		b, _ := json.Marshal(map[string]any{
			"doctorName": "Dra. López", "consultDate": "2026-01-15",
			"photoBase64": base64.StdEncoding.EncodeToString(realPhoto(9)),
			"medications": []map[string]any{validMedicationPayload()},
		})
		return strings.NewReader(string(b))
	}

	w.store.SetDown(true)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/children/"+w.child.String()+"/consultations", body()))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "photo_storage_unavailable")
	require.Equal(t, 0, countConsultations(t, w.pool, w.child))
	for _, e := range logs.all() {
		require.NotContains(t, e.Message, "p/", "no object name in error_logs")
	}

	w.store.SetDown(false)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/children/"+w.child.String()+"/consultations", body()))
	require.Equal(t, http.StatusCreated, rec.Code)
	var created map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	require.Equal(t, base64.StdEncoding.EncodeToString(realPhoto(9)), created["photoBase64"], "the answer is the same JSON as before")
}
