package photos_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func fullEnv(t *testing.T) map[string]string {
	return map[string]string{
		"R2_ACCOUNT_ID": "acc", "PHOTOS_R2_BUCKET": "peditrack-photos-dev", "PHOTOS_R2_ACCESS_KEY_ID": "AK",
		"PHOTOS_R2_SECRET_ACCESS_KEY": "SK", "PHOTO_AGE_IDENTITIES": newKey(t).String(),
	}
}

func TestLoadConfig_NothingSetKeepsPhotosInTheDatabase(t *testing.T) {
	s, err := photos.LoadConfig(env(nil))
	require.NoError(t, err)
	require.False(t, s.Enabled)
	require.Contains(t, s.Note, "fotos en la base: falta")
	require.Contains(t, s.Note, "PHOTO_AGE_IDENTITIES")
	require.Contains(t, s.Note, "PHOTOS_R2_BUCKET")
}

func TestLoadConfig_AHalfIsStillTheDatabaseAndNamesWhatIsMissing(t *testing.T) {
	e := fullEnv(t)
	delete(e, "PHOTOS_R2_SECRET_ACCESS_KEY")
	s, err := photos.LoadConfig(env(e))
	require.NoError(t, err)
	require.False(t, s.Enabled)
	require.Contains(t, s.Note, "PHOTOS_R2_SECRET_ACCESS_KEY")
	require.NotContains(t, s.Note, "AGE-SECRET-KEY")
}

func TestLoadConfig_Complete(t *testing.T) {
	e := fullEnv(t)
	s, err := photos.LoadConfig(env(e))
	require.NoError(t, err)
	require.True(t, s.Enabled)
	require.Equal(t, "peditrack-photos-dev", s.Config.Bucket)
	require.Len(t, s.Config.Identities, 1)
	require.NotContains(t, s.Config.String(), "SK")
	require.NotContains(t, s.Config.String(), "AGE-SECRET-KEY")
	require.Equal(t, "photos{bucket=peditrack-photos-dev keys=1}", s.Config.String())

	svc, store, err := s.Config.Open(nil)
	require.NoError(t, err)
	require.True(t, svc.Enabled())
	require.NotNil(t, store)
}

func TestLoadConfig_AnInvalidKeyIsAnErrorThatNeverRepeatsIt(t *testing.T) {
	e := fullEnv(t)
	e["PHOTO_AGE_IDENTITIES"] = "AGE-SECRET-KEY-1garbage"
	_, err := photos.LoadConfig(env(e))
	require.Error(t, err)
	require.NotContains(t, err.Error(), "garbage")
}

func TestLoadConfig_MemoryDriverOnlyOnLocalhost(t *testing.T) {
	_, err := photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "memory", "FRONTEND_ORIGIN": "https://dev.pedi-track.com"}))
	require.Error(t, err)
	_, err = photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "memory"}))
	require.Error(t, err, "no origin is not localhost")

	for _, origin := range []string{"http://localhost:5173", "http://127.0.0.1:5173"} {
		s, err := photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "memory", "FRONTEND_ORIGIN": origin}))
		require.NoError(t, err)
		require.True(t, s.Enabled)
		require.Equal(t, "photos{driver=memory}", s.Config.String())
		require.Len(t, s.Config.Identities, 1, "a key of the run when none is given")
		svc, store, err := s.Config.Open(nil)
		require.NoError(t, err)
		_, isMem := store.(*objectstore.MemoryStore)
		require.True(t, isMem)
		ref, err := svc.Save(context.Background(), jpeg(1))
		require.NoError(t, err)
		_, err = svc.Load(context.Background(), ref)
		require.NoError(t, err)
	}

	given := newKey(t)
	s, err := photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "memory", "FRONTEND_ORIGIN": "http://localhost:5173", "PHOTO_AGE_IDENTITIES": given.String()}))
	require.NoError(t, err)
	require.Equal(t, given.Recipient().String(), s.Config.Identities[0].Recipient().String())
	_, err = photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "memory", "FRONTEND_ORIGIN": "http://localhost:5173", "PHOTO_AGE_IDENTITIES": "bad"}))
	require.Error(t, err)
}

func TestLoadConfig_UnknownDriver(t *testing.T) {
	_, err := photos.LoadConfig(env(map[string]string{"PHOTOS_DRIVER": "s3"}))
	require.Error(t, err)
}
