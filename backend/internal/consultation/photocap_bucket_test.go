package consultation_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func (w *bucketWorld) objects(t *testing.T) int {
	t.Helper()
	list, err := w.store.List(context.Background(), photos.ObjectPrefix)
	require.NoError(t, err)
	return len(list)
}

// specs/114: with the account at its 100 photos, another one is refused before anything goes to the bucket.
func TestBucket_AtThePhotoCapNothingIsUploaded(t *testing.T) {
	w := newBucketWorld(t)
	var account uuid.UUID
	require.NoError(t, w.pool.QueryRow(context.Background(), `SELECT account_id FROM children WHERE id = $1`, w.child).Scan(&account))
	withPhoto, err := w.create(t, realPhoto(1))
	require.NoError(t, err)
	fillPhotos(t, w.pool, w.child, consultation.MaxPhotosPerAccount-1)
	require.Equal(t, 1, w.objects(t))

	_, err = w.create(t, realPhoto(2))
	require.ErrorIs(t, err, consultation.ErrPhotoLimit)
	own := consultationInput()
	own.Photo = realPhoto(3)
	_, err = w.svc.CreateOwnConsultation(context.Background(), account, own)
	require.ErrorIs(t, err, consultation.ErrPhotoLimit)
	require.Equal(t, 1, w.objects(t), "no upload")

	// Editing one saved without a photo cannot add the 101st either.
	bare, err := w.create(t, nil)
	require.NoError(t, err)
	got, err := w.repo.GetByID(context.Background(), bare.ID)
	require.NoError(t, err)
	in := inputOf(got)
	in.Photo = realPhoto(4)
	_, err = w.svc.UpdateConsultation(context.Background(), bare.ID, in, account)
	require.ErrorIs(t, err, consultation.ErrPhotoLimit)
	require.Equal(t, 1, w.objects(t), "no upload")

	// Replacing a photo it already has is still allowed with the account full.
	got, err = w.repo.GetByID(context.Background(), withPhoto.ID)
	require.NoError(t, err)
	in = inputOf(got)
	in.Photo = realPhoto(5)
	updated, err := w.svc.UpdateConsultation(context.Background(), withPhoto.ID, in, account)
	require.NoError(t, err)
	require.Equal(t, realPhoto(5), updated.Photo)
}
