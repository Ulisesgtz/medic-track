package childmerge_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/childmerge"
)

// specs/084: a photo that lives in the bucket counts as a photo, and the union moves its reference without touching the object.
func TestMerge_PhotosInTheBucketCountAndKeepTheirObject(t *testing.T) {
	w := newWorld(t, "tutor", account.PlanPaid)
	ctx := context.Background()
	consultationObject, cardObject := "p/"+uuid.NewString(), "p/"+uuid.NewString()
	exec(t, w.pool, `UPDATE consultations SET photo = ''::bytea, photo_object = $2, photo_size = 4, photo_type = 'png' WHERE id = $1`, w.consultation, consultationObject)
	exec(t, w.pool, `UPDATE vaccine_card_photos SET photo = ''::bytea, photo_object = $2, photo_size = 4, photo_type = 'png' WHERE id = $1`, w.cardPhoto, cardObject)
	// The family already keeps 100 prescription photos, all in the bucket: adding Laura's one passes the cap, so the preview says so.
	exec(t, w.pool, `INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo, photo_object, photo_size, photo_type)
		SELECT $1, $2, 'Dr. Relleno', '2026-01-01', ''::bytea, 'p/' || gen_random_uuid()::text, 4, 'jpeg' FROM generate_series(1, 100)`, w.anaChild, w.ana)

	repo := childmerge.NewRepository(w.pool)
	previews, err := repo.Preview(ctx, w.laura, []childmerge.PairInput{w.pair(nil)})
	require.NoError(t, err)
	require.Len(t, previews, 1)
	var kinds []string
	for _, o := range previews[0].OverLimits {
		kinds = append(kinds, o.Kind)
	}
	require.Contains(t, kinds, "consultationPhotos", "photos in the bucket count toward the cap")

	_, err = repo.Merge(ctx, w.laura, w.pair(nil))
	require.NoError(t, err)

	var child uuid.UUID
	var object string
	require.NoError(t, w.pool.QueryRow(ctx, `SELECT child_id, photo_object FROM consultations WHERE id = $1`, w.consultation).Scan(&child, &object))
	require.Equal(t, w.anaChild, child)
	require.Equal(t, consultationObject, object, "the object does not change: the union only moves the reference")
	require.NoError(t, w.pool.QueryRow(ctx, `SELECT child_id, photo_object FROM vaccine_card_photos WHERE id = $1`, w.cardPhoto).Scan(&child, &object))
	require.Equal(t, w.anaChild, child)
	require.Equal(t, cardObject, object)
}
