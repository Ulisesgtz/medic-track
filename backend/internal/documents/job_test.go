package documents_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/documents"
)

type fakeExpirer struct {
	mu    sync.Mutex
	calls int
	err   error
}

func (f *fakeExpirer) ExpirePending(context.Context, time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	return 2, f.err
}

func (f *fakeExpirer) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

type fakeReporter struct {
	mu        sync.Mutex
	reports   []string
	recovered int
}

func (r *fakeReporter) Report(kind, message string, _ *uuid.UUID) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.reports = append(r.reports, kind+": "+message)
}

func (r *fakeReporter) Recovered(string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.recovered++
}

func (r *fakeReporter) snapshot() ([]string, int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.reports...), r.recovered
}

func runFor(t *testing.T, e *fakeExpirer, rep *fakeReporter) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		documents.RunExpiry(ctx, e, rep, 5*time.Millisecond)
		close(done)
	}()
	require.Eventually(t, func() bool { return e.count() >= 2 }, 2*time.Second, 5*time.Millisecond)
	cancel()
	<-done
}

func TestRunExpiry_WorksEveryIntervalAndStopsWithTheContext(t *testing.T) {
	rep := &fakeReporter{}
	runFor(t, &fakeExpirer{}, rep)
	reports, recovered := rep.snapshot()
	require.Empty(t, reports)
	require.GreaterOrEqual(t, recovered, 1)
}

func TestRunExpiry_ReportsAFailureWithAFixedMessage(t *testing.T) {
	rep := &fakeReporter{}
	runFor(t, &fakeExpirer{err: errors.New("secret detail of the database")}, rep)
	reports, _ := rep.snapshot()
	require.NotEmpty(t, reports)
	require.Equal(t, "expire: documents job failed: could not drop the files waiting for a document", reports[0])
	require.NotContains(t, reports[0], "secret")
}

func TestRunExpiry_WithoutAReporterDoesNotPanic(t *testing.T) {
	e := &fakeExpirer{err: errors.New("x")}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		documents.RunExpiry(ctx, e, nil, 5*time.Millisecond)
		close(done)
	}()
	require.Eventually(t, func() bool { return e.count() >= 2 }, 2*time.Second, 5*time.Millisecond)
	cancel()
	<-done
}
