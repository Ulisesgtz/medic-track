package vaccination_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"filippo.io/age"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

// specs/084: the photos of the paper card live encrypted in the bucket when it is configured.

func newBucketService(t *testing.T) (*vaccination.Service, *objectstore.MemoryStore, family) {
	t.Helper()
	pool := testPool(t)
	store := objectstore.NewMemoryStore()
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	repo := vaccination.NewRepository(pool).WithPhotos(photos.NewService(store, pool, []*age.X25519Identity{key}))
	t.Cleanup(func() {
		// Only the objects this test's own store holds: a global filter would erase what other packages just queued.
		list, _ := store.List(context.Background(), "p/")
		keys := make([]string, len(list))
		for i, o := range list {
			keys[i] = o.Key
		}
		_, _ = pool.Exec(context.Background(), `DELETE FROM photo_object_deletions WHERE object_key = ANY($1)`, keys)
	})
	return vaccination.NewService(repo), store, newFamily(t, pool)
}

func TestPhotosBucket_SavedEncryptedReadBackAndDeletedWithItsObjectQueued(t *testing.T) {
	svc, store, f := newBucketService(t)
	pool := testPool(t)
	ctx := context.Background()

	meta, err := svc.AddPhoto(ctx, f.childID, f.accountID, b64(jpegHead))
	require.NoError(t, err)

	var object *string
	var bytes int
	require.NoError(t, pool.QueryRow(ctx, `SELECT photo_object, octet_length(photo) FROM vaccine_card_photos WHERE id = $1`, meta.ID).Scan(&object, &bytes))
	require.NotNil(t, object)
	require.Equal(t, 0, bytes, "no bytes in the database")
	sealed, ok := store.Bytes(*object)
	require.True(t, ok)
	require.NotContains(t, string(sealed), string(jpegHead[4:]))

	got, err := svc.GetPhoto(ctx, f.childID, meta.ID)
	require.NoError(t, err)
	require.Equal(t, jpegHead, got)

	require.NoError(t, svc.DeletePhoto(ctx, f.childID, meta.ID))
	var queued int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM photo_object_deletions WHERE object_key = $1`, *object).Scan(&queued))
	require.Equal(t, 1, queued, "the object is queued in the same transaction that deletes the row")
}

func TestPhotosBucket_StorageDownSavesNothing(t *testing.T) {
	svc, store, f := newBucketService(t)
	store.SetDown(true)

	_, err := svc.AddPhoto(context.Background(), f.childID, f.accountID, b64(jpegHead))
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	list, err := svc.ListPhotos(context.Background(), f.childID)
	require.NoError(t, err)
	require.Empty(t, list)
}

func TestPhotosBucket_TheTransactionFailingAfterTheUploadQueuesTheObject(t *testing.T) {
	svc, store, f := newBucketService(t)
	pool := testPool(t)
	ctx := context.Background()

	_, err := svc.AddPhoto(ctx, uuid.New(), f.accountID, b64(jpegHead)) // no such child: found out inside the transaction
	require.ErrorIs(t, err, vaccination.ErrChildNotFound)

	list, _ := store.List(ctx, "p/")
	require.Len(t, list, 1, "it was uploaded before the transaction")
	var queued int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM photo_object_deletions WHERE object_key = ANY($1)`, keysOf(list)).Scan(&queued))
	require.Equal(t, 1, queued, "and it is queued, not kept")
}

func keysOf(list []objectstore.Object) []string {
	out := make([]string, len(list))
	for i, o := range list {
		out[i] = o.Key
	}
	return out
}

func TestPhotosBucket_ReadingWithTheStorageDownIs503AndAMissingPhotoStays404(t *testing.T) {
	svc, store, f := newBucketService(t)
	ctx := context.Background()
	meta, err := svc.AddPhoto(ctx, f.childID, f.accountID, b64(jpegHead))
	require.NoError(t, err)

	h := vaccination.NewHandler(svc, httpx.NewResponder(&capture{}))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			next.ServeHTTP(w, req.WithContext(access.WithAccess(req.Context(), access.Access{Level: access.Full, ActorAccountID: f.accountID})))
		})
	})
	r.Get("/children/{childId}/vaccine-card-photos/{photoId}", h.GetPhoto)
	r.Post("/children/{childId}/vaccine-card-photos", h.AddPhoto)
	get := func(id uuid.UUID) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/children/"+f.childID.String()+"/vaccine-card-photos/"+id.String(), nil))
		return rec
	}

	require.Equal(t, http.StatusOK, get(meta.ID).Code)
	store.SetDown(true)
	rec := get(meta.ID)
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "photo_storage_unavailable")
	require.Equal(t, http.StatusNotFound, get(uuid.New()).Code)

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/children/"+f.childID.String()+"/vaccine-card-photos",
		strings.NewReader(`{"photoBase64":"`+b64(jpegHead)+`"}`)))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code, "saving with the storage down")
}

// specs/114: with the card full, another photo is refused before anything goes to the bucket.
func TestPhotosBucket_AtTheCapNothingIsUploaded(t *testing.T) {
	svc, store, f := newBucketService(t)
	ctx := context.Background()
	for i := 0; i < vaccination.MaxPhotosPerChild; i++ {
		_, err := svc.AddPhoto(ctx, f.childID, f.accountID, b64(jpegHead))
		require.NoError(t, err)
	}
	_, err := svc.AddPhoto(ctx, f.childID, f.accountID, b64(jpegHead))
	require.ErrorIs(t, err, vaccination.ErrPhotoLimit)
	list, err := store.List(ctx, photos.ObjectPrefix)
	require.NoError(t, err)
	require.Len(t, list, vaccination.MaxPhotosPerChild, "no upload for the refused one")
}
