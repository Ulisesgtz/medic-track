package migrate

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func acquireConn(t *testing.T, pool *pgxpool.Pool) *pgxpool.Conn {
	t.Helper()
	c, err := pool.Acquire(context.Background())
	require.NoError(t, err)
	return c
}

func TestAcquireLock_SecondWaitsUntilTheFirstReleases(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	c1, c2 := acquireConn(t, pool), acquireConn(t, pool)
	defer c2.Release()

	release1, err := acquireLock(ctx, c1.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)

	got := make(chan error, 1)
	go func() {
		release2, err := acquireLock(ctx, c2.Conn(), 5*time.Second, 10*time.Millisecond)
		if err == nil {
			release2()
		}
		got <- err
	}()

	select {
	case <-got:
		t.Fatal("the second acquired the lock while the first held it")
	case <-time.After(300 * time.Millisecond):
	}
	release1()
	c1.Release()
	select {
	case err := <-got:
		require.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("the second never got the lock")
	}
}

func TestAcquireLock_TimesOutWithErrLockTimeout(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	c1, c2 := acquireConn(t, pool), acquireConn(t, pool)
	defer c1.Release()
	defer c2.Release()

	release1, err := acquireLock(ctx, c1.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)
	defer release1()

	start := time.Now()
	_, err = acquireLock(ctx, c2.Conn(), 200*time.Millisecond, 20*time.Millisecond)
	require.ErrorIs(t, err, ErrLockTimeout)
	require.Less(t, time.Since(start), 2*time.Second)
}

func TestAcquireLock_ContextCancelStopsWaiting(t *testing.T) {
	pool, _ := newTestDB(t)
	c1, c2 := acquireConn(t, pool), acquireConn(t, pool)
	defer c1.Release()
	defer c2.Release()
	_, err := acquireLock(context.Background(), c1.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)

	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	_, err = acquireLock(ctx, c2.Conn(), time.Minute, 20*time.Millisecond)
	require.ErrorIs(t, err, context.DeadlineExceeded)
}

func TestAcquireLock_ClosingTheHoldingConnectionFreesIt(t *testing.T) {
	pool, _ := newTestDB(t)
	ctx := context.Background()
	c1, c2 := acquireConn(t, pool), acquireConn(t, pool)
	defer c2.Release()

	_, err := acquireLock(ctx, c1.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)
	require.NoError(t, c1.Hijack().Close(ctx)) // the process "dies" without unlocking

	release2, err := acquireLock(ctx, c2.Conn(), time.Second, 10*time.Millisecond)
	require.NoError(t, err)
	release2()
}
