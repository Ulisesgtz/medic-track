package photos

import (
	"context"
	"io"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

// hungStore never finishes a Put: it waits for its context to end.
type hungStore struct{ *objectstore.MemoryStore }

func (hungStore) Put(ctx context.Context, _ string, _ io.Reader, _ int64, _ ...objectstore.PutOption) error {
	<-ctx.Done()
	return ctx.Err()
}

type queue struct{ keys []any }

func (q *queue) Exec(ctx context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	if ctx.Err() == nil {
		q.keys = append(q.keys, args...)
	}
	return pgconn.CommandTag{}, ctx.Err()
}

// specs/114: a Put cut by a deadline or by the client leaving may have reached the bucket: its bytes stay counted and its
// name goes to the queue of deletions.
func TestDailyLimit_ACutUploadStaysCountedAndIsQueued(t *testing.T) {
	id, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	sealed, err := Seal(make([]byte, 100), id.Recipient())
	require.NoError(t, err)

	for name, ctx := range map[string]func() context.Context{
		"timeout": context.Background,
		"the client left": func() context.Context {
			c, cancel := context.WithCancel(context.Background())
			cancel()
			return c
		},
	} {
		t.Run(name, func(t *testing.T) {
			db := &queue{}
			svc := NewService(hungStore{objectstore.NewMemoryStore()}, db, []*age.X25519Identity{id}).WithDailyLimit(int64(len(sealed)), &capReports{})
			svc.timeout = 20 * time.Millisecond

			_, err := svc.SaveFile(ctx(), make([]byte, 100), "jpeg")
			require.ErrorIs(t, err, ErrStorageUnavailable)
			require.Len(t, db.keys, 1)
			require.Regexp(t, `^p/`, db.keys[0])

			_, err = svc.SaveFile(context.Background(), make([]byte, 100), "jpeg")
			require.ErrorIs(t, err, ErrDailyLimit, "the bytes were not given back")
		})
	}
}
