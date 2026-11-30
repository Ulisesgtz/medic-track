package dataexport

import (
	"bytes"
	"context"
	"testing"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// specs/084: the ZIP reads the photos that live in the bucket and names them by their stored type.
func TestWrite_PhotosThatLiveInTheBucketGoInTheZipWithTheSameBytes(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := seedFamily(t, pool)
	store := objectstore.NewMemoryStore()
	key, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	svc := photos.NewService(store, pool, []*age.X25519Identity{key})

	move := func(table string, id uuid.UUID, img []byte, emptyValue string) {
		ref, err := svc.Save(ctx, img)
		require.NoError(t, err)
		_, err = pool.Exec(ctx, `UPDATE `+table+` SET photo = `+emptyValue+`, photo_object = $2, photo_size = $3, photo_type = $4 WHERE id = $1`,
			id, ref.Object, ref.Size, ref.Type)
		require.NoError(t, err)
	}
	move("consultations", f.Consultation, jpegBytes, "''::bytea")
	move("vaccine_card_photos", f.CardPhoto, pngBytes, "''::bytea")
	move("medicine_cabinet_items", f.Cabinet, jpegBytes, "NULL")

	h := NewHandler(nil, pool, nil).WithPhotos(svc)
	e, err := Collect(ctx, pool, Own(f.Owner), exportNow)
	require.NoError(t, err)
	var buf bytes.Buffer
	require.NoError(t, Write(ctx, &buf, e, h.photo(f.Owner)))
	files := unzip(t, buf.Bytes())

	require.Equal(t, jpegBytes, files["fotos/recetas/"+f.Consultation.String()+".jpg"])
	require.Equal(t, pngBytes, files["fotos/cartilla/"+f.CardPhoto.String()+".png"])
	require.Equal(t, jpegBytes, files["fotos/botiquin/"+f.Cabinet.String()+".jpg"])
	require.Contains(t, string(files["consultas.csv"]), "fotos/recetas/"+f.Consultation.String()+".jpg", "the CSV still names the photo")

	// With the bucket down the ZIP stops like any failed read, instead of leaving a photo out without saying.
	store.SetDown(true)
	var cut bytes.Buffer
	require.Error(t, Write(ctx, &cut, e, h.photo(f.Owner)))
}

func TestExtensionOfType(t *testing.T) {
	for in, want := range map[string]string{"jpeg": "jpg", "png": "png", "gif": "gif", "webp": "webp", "heic": "heic", "x": "bin"} {
		require.Equal(t, want, extensionOfType(in))
	}
}
