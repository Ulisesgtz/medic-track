package photos_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"

	"filippo.io/age"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func newService(t *testing.T) (*photos.Service, *objectstore.MemoryStore) {
	t.Helper()
	store := objectstore.NewMemoryStore()
	return photos.NewService(store, nil, []*age.X25519Identity{newKey(t)}), store
}

func TestSave_EncryptsUnderAnOpaqueName(t *testing.T) {
	svc, store := newService(t)
	img := jpeg(7)
	ref, err := svc.Save(context.Background(), img)
	require.NoError(t, err)

	require.Regexp(t, `^p/[0-9a-f-]{36}$`, ref.Object, "no account, child or health in the name")
	require.Equal(t, photos.Ref{Object: ref.Object, Size: len(img), Type: "jpeg"}, ref)
	stored, ok := store.Bytes(ref.Object)
	require.True(t, ok)
	require.NotContains(t, string(stored), string(img[4:20]), "what the bucket holds is not the image")
}

func TestSave_RefusesWhatIsNotAnImage(t *testing.T) {
	svc, store := newService(t)
	_, err := svc.Save(context.Background(), []byte("%PDF-1.7 hello"))
	require.ErrorIs(t, err, photos.ErrNotAnImage)
	list, _ := store.List(context.Background(), "")
	require.Empty(t, list)
}

func TestSave_StorageDownIsUnavailableAndLeavesNothing(t *testing.T) {
	svc, store := newService(t)
	store.SetDown(true)
	_, err := svc.Save(context.Background(), jpeg(1))
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	store.SetDown(false)
	list, _ := store.List(context.Background(), "")
	require.Empty(t, list)
}

func TestLoad_ReturnsWhatWasSaved(t *testing.T) {
	svc, _ := newService(t)
	img := jpeg(3)
	ref, err := svc.Save(context.Background(), img)
	require.NoError(t, err)
	got, err := svc.Load(context.Background(), ref)
	require.NoError(t, err)
	require.Equal(t, img, got)
}

func TestLoad_FailuresAreAllUnavailable(t *testing.T) {
	svc, store := newService(t)
	ref, err := svc.Save(context.Background(), jpeg(3))
	require.NoError(t, err)

	t.Run("missing object", func(t *testing.T) {
		_, err := svc.Load(context.Background(), photos.Ref{Object: "p/none", Size: 1, Type: "jpeg"})
		require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	})
	t.Run("storage down", func(t *testing.T) {
		store.SetDown(true)
		defer store.SetDown(false)
		_, err := svc.Load(context.Background(), ref)
		require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	})
	t.Run("altered object", func(t *testing.T) {
		b, _ := store.Bytes(ref.Object)
		altered := append([]byte{}, b...)
		altered[len(altered)-2] ^= 0xff
		store.SetObject("p/altered", altered)
		_, err := svc.Load(context.Background(), photos.Ref{Object: "p/altered", Size: ref.Size, Type: "jpeg"})
		require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	})
	t.Run("size that does not match", func(t *testing.T) {
		_, err := svc.Load(context.Background(), photos.Ref{Object: ref.Object, Size: ref.Size + 1, Type: "jpeg"})
		require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	})
	t.Run("a nil service holds nothing", func(t *testing.T) {
		var none *photos.Service
		require.False(t, none.Enabled())
		_, err := none.Load(context.Background(), ref)
		require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	})
}

// flakyStore fails the first `failures` downloads, like a network blip.
type flakyStore struct {
	*objectstore.MemoryStore
	failures int
}

func (f *flakyStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	if f.failures > 0 {
		f.failures--
		return nil, errors.New("blip")
	}
	return f.MemoryStore.Get(ctx, key)
}

func TestLoad_TriesAgainOnce(t *testing.T) {
	mem := objectstore.NewMemoryStore()
	flaky := &flakyStore{MemoryStore: mem}
	svc := photos.NewService(flaky, nil, []*age.X25519Identity{newKey(t)})
	ref, err := svc.Save(context.Background(), jpeg(3))
	require.NoError(t, err)

	flaky.failures = 1
	got, err := svc.Load(context.Background(), ref)
	require.NoError(t, err, "one blip is tried again")
	require.Equal(t, jpeg(3), got)

	flaky.failures = 2
	_, err = svc.Load(context.Background(), ref)
	require.ErrorIs(t, err, photos.ErrStorageUnavailable, "two in a row give up")
}

func TestRead_ChoosesTheObjectOrTheLegacyBytes(t *testing.T) {
	svc, _ := newService(t)
	img := jpeg(5)
	ref, err := svc.Save(context.Background(), img)
	require.NoError(t, err)

	got, err := svc.Read(context.Background(), &ref, nil)
	require.NoError(t, err)
	require.Equal(t, img, got)
	got, err = svc.Read(context.Background(), nil, []byte("legacy"))
	require.NoError(t, err)
	require.Equal(t, "legacy", string(got))
}

func TestSQLConditions(t *testing.T) {
	require.Equal(t, "(c.photo_object IS NOT NULL OR octet_length(c.photo) > 0)", photos.HasPhotoSQL("c"))
	require.Equal(t, "(photo_object IS NOT NULL OR octet_length(photo) > 0)", photos.HasPhotoSQL(""))
	require.Equal(t, "(i.photo_object IS NOT NULL OR i.photo IS NOT NULL)", photos.HasCabinetPhotoSQL("i"))
}

func TestEnqueueAndDiscard(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := photos.NewService(objectstore.NewMemoryStore(), pool, []*age.X25519Identity{newKey(t)})

	key := "p/test-enqueue-and-discard"
	t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM photo_object_deletions WHERE object_key = $1`, key) })

	require.NoError(t, photos.Enqueue(ctx, pool, key))
	require.NoError(t, photos.Enqueue(ctx, pool, key), "queuing twice is the same")
	n, ok := queued(t, pool, key)
	require.True(t, ok)
	require.Equal(t, 0, n)

	_, _ = pool.Exec(ctx, `DELETE FROM photo_object_deletions WHERE object_key = $1`, key)
	svc.Discard(ctx, key)
	_, ok = queued(t, pool, key)
	require.True(t, ok)

	var none *photos.Service
	none.Discard(ctx, key) // no panic
	svc.Discard(ctx, "")
}

func TestSaveFile_RoundTripsAnAlmostTenMiBPDF(t *testing.T) {
	svc, store := newService(t)
	pdf := append([]byte("%PDF-1.7\n"), bytes.Repeat([]byte{'x'}, 10<<20-9)...)
	require.Len(t, pdf, 10<<20)
	ref, err := svc.SaveFile(context.Background(), pdf, "pdf")
	require.NoError(t, err)
	require.Regexp(t, `^p/[0-9a-f-]{36}$`, ref.Object)
	require.Equal(t, photos.Ref{Object: ref.Object, Size: 10 << 20, Type: "pdf"}, ref)
	sealed, ok := store.Bytes(ref.Object)
	require.True(t, ok)
	require.Less(t, len(sealed), photos.MaxSealedBytes, "the sealed PDF fits what a download reads")
	got, err := svc.Load(context.Background(), ref)
	require.NoError(t, err)
	require.Equal(t, pdf, got)
}

func TestSaveFile_StorageDownIsUnavailableAndLeavesNothing(t *testing.T) {
	svc, store := newService(t)
	store.SetDown(true)
	_, err := svc.SaveFile(context.Background(), []byte("%PDF-1.7"), "pdf")
	require.ErrorIs(t, err, photos.ErrStorageUnavailable)
	store.SetDown(false)
	list, _ := store.List(context.Background(), "")
	require.Empty(t, list)
}

func TestSealText_IsNotPlainAndOnlyTheSameKeyOpensIt(t *testing.T) {
	svc, _ := newService(t)
	link := "https://visor.hospital.example/estudio?id=42"
	sealed, err := svc.SealText(link)
	require.NoError(t, err)
	require.NotContains(t, string(sealed), "hospital")
	require.NotContains(t, string(sealed), "estudio")
	got, err := svc.OpenText(sealed)
	require.NoError(t, err)
	require.Equal(t, link, got)

	other := photos.NewService(objectstore.NewMemoryStore(), nil, []*age.X25519Identity{newKey(t)})
	_, err = other.OpenText(sealed)
	require.Error(t, err, "another key does not open it")
	_, err = svc.OpenText([]byte("not sealed"))
	require.Error(t, err)
}

func TestSealText_ARotatedKeyStillOpensWhatTheOldOneSealed(t *testing.T) {
	oldKey, newer := newKey(t), newKey(t)
	before := photos.NewService(objectstore.NewMemoryStore(), nil, []*age.X25519Identity{oldKey})
	sealed, err := before.SealText("https://x.example")
	require.NoError(t, err)
	after := photos.NewService(objectstore.NewMemoryStore(), nil, []*age.X25519Identity{newer, oldKey})
	got, err := after.OpenText(sealed)
	require.NoError(t, err)
	require.Equal(t, "https://x.example", got)
}
