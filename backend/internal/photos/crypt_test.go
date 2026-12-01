package photos_test

import (
	"testing"

	"filippo.io/age"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func newKey(t *testing.T) *age.X25519Identity {
	t.Helper()
	id, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	return id
}

func TestSealOpen_RoundTrip(t *testing.T) {
	id := newKey(t)
	sealed, err := photos.Seal([]byte("\xff\xd8\xffphoto"), id.Recipient())
	require.NoError(t, err)
	require.NotContains(t, string(sealed), "photo", "what is stored is not the image")
	plain, err := photos.Open(sealed, []age.Identity{id})
	require.NoError(t, err)
	require.Equal(t, "\xff\xd8\xffphoto", string(plain))
}

func TestOpen_AlteredOrForeignContentFails(t *testing.T) {
	id := newKey(t)
	sealed, err := photos.Seal([]byte("secret image bytes"), id.Recipient())
	require.NoError(t, err)

	altered := append([]byte{}, sealed...)
	altered[len(altered)-3] ^= 0xff
	_, err = photos.Open(altered, []age.Identity{id})
	require.Error(t, err)

	_, err = photos.Open(sealed, []age.Identity{newKey(t)})
	require.Error(t, err, "another key does not open it")
	_, err = photos.Open([]byte("not age"), []age.Identity{id})
	require.Error(t, err)
}

func TestOpen_AnyOfTheIdentitiesOpens(t *testing.T) {
	old, current := newKey(t), newKey(t)
	sealed, err := photos.Seal([]byte("x"), old.Recipient())
	require.NoError(t, err)
	plain, err := photos.Open(sealed, []age.Identity{current, old})
	require.NoError(t, err)
	require.Equal(t, "x", string(plain))
}

func TestParseIdentities(t *testing.T) {
	a, b := newKey(t), newKey(t)
	ids, err := photos.ParseIdentities(" " + a.String() + " , " + b.String() + ",")
	require.NoError(t, err)
	require.Len(t, ids, 2)
	require.Equal(t, a.Recipient().String(), ids[0].Recipient().String(), "the first one encrypts")

	_, err = photos.ParseIdentities("")
	require.Error(t, err)
	_, err = photos.ParseIdentities(a.String() + ",AGE-SECRET-KEY-1nope")
	require.Error(t, err)
	require.NotContains(t, err.Error(), "nope", "the key is never repeated")
}
