package photos

import (
	"bytes"
	"context"
	"sync"
	"testing"
	"time"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/objectstore"
)

type capReports struct {
	mu       sync.Mutex
	messages []string
}

func (r *capReports) Report(kind, message string, account *uuid.UUID) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.messages = append(r.messages, kind+": "+message)
	if account != nil {
		panic("the daily cap names nobody")
	}
}

func (r *capReports) Recovered(string) {}

func capService(t *testing.T) (*Service, *objectstore.MemoryStore, int64) {
	t.Helper()
	id, err := age.GenerateX25519Identity()
	require.NoError(t, err)
	store := objectstore.NewMemoryStore()
	svc := NewService(store, nil, []*age.X25519Identity{id})
	sealed, err := Seal(make([]byte, 100), id.Recipient())
	require.NoError(t, err)
	return svc, store, int64(len(sealed))
}

func objects(t *testing.T, store *objectstore.MemoryStore) int {
	t.Helper()
	list, err := store.List(context.Background(), ObjectPrefix)
	require.NoError(t, err)
	return len(list)
}

func TestDailyLimit_StopsAtTheCapUntilTheNextUTCDay(t *testing.T) {
	svc, store, size := capService(t)
	reports := &capReports{}
	svc.WithDailyLimit(2*size, reports)
	now := time.Date(2027, 1, 1, 23, 59, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }
	save := func() error {
		_, err := svc.SaveFile(context.Background(), make([]byte, 100), "jpeg")
		return err
	}

	require.NoError(t, save())
	require.NoError(t, save(), "exactly the cap still fits")
	err := save()
	require.ErrorIs(t, err, ErrDailyLimit)
	require.ErrorIs(t, err, ErrStorageUnavailable, "the caller answers the 503 that already exists")
	require.ErrorIs(t, save(), ErrDailyLimit)
	require.Equal(t, 2, objects(t, store), "nothing was written past the cap")
	require.Equal(t, []string{"daily-limit: photo uploads stopped: the daily limit of the bucket was reached"}, reports.messages, "once a day")

	now = now.Add(2 * time.Minute) // the next UTC day
	require.NoError(t, save())
	require.NoError(t, save())
	require.ErrorIs(t, save(), ErrDailyLimit)
	require.Len(t, reports.messages, 2, "and warns again that day")
}

func TestDailyLimit_AFailedUploadGivesItsBytesBack(t *testing.T) {
	svc, store, size := capService(t)
	svc.WithDailyLimit(size, &capReports{})
	store.FailPut = objectstore.ErrDown
	_, err := svc.SaveFile(context.Background(), make([]byte, 100), "jpeg")
	require.ErrorIs(t, err, ErrStorageUnavailable)
	require.NotErrorIs(t, err, ErrDailyLimit)

	store.FailPut = nil
	_, err = svc.SaveFile(context.Background(), make([]byte, 100), "jpeg")
	require.NoError(t, err)
}

func TestDailyLimit_ZeroTurnsItOff(t *testing.T) {
	svc, _, _ := capService(t)
	svc.WithDailyLimit(0, &capReports{})
	_, err := svc.SaveFile(context.Background(), bytes.Repeat([]byte{1}, 1000), "jpeg")
	require.NoError(t, err)
	require.Nil(t, (*Service)(nil).WithDailyLimit(1, &capReports{}), "no bucket, no cap")
}
