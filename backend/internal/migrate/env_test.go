package migrate

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestLockTimeoutFromEnv(t *testing.T) {
	env := func(v string) func(string) string {
		return func(k string) string {
			require.Equal(t, "MIGRATE_LOCK_TIMEOUT", k)
			return v
		}
	}
	got, err := LockTimeoutFromEnv(env(""))
	require.NoError(t, err)
	require.Equal(t, 2*time.Minute, got, "default")

	got, err = LockTimeoutFromEnv(env("45s"))
	require.NoError(t, err)
	require.Equal(t, 45*time.Second, got)

	for _, bad := range []string{"abc", "0s", "-5s", "10"} {
		_, err = LockTimeoutFromEnv(env(bad))
		require.ErrorContains(t, err, "MIGRATE_LOCK_TIMEOUT", bad)
		require.NotContains(t, err.Error(), bad+"\"", "the value is not echoed back")
	}
}
