package objectstore

import (
	"bytes"
	"context"
	"errors"
	"io"
	"sort"
	"strings"
	"sync"
	"time"
)

// ErrDown is what a MemoryStore answers while it is set down.
var ErrDown = errors.New("storage is down")

type downKey struct{}

// WithDown marks a context so a MemoryStore answers «down» to what is done with it, and only to that: a test can put the bucket
// down for one request while the rest of the run goes on (specs/084, the E2E of the 503).
func WithDown(ctx context.Context) context.Context { return context.WithValue(ctx, downKey{}, true) }

// MemoryStore keeps the objects in memory: for tests, the local integration run and PHOTOS_DRIVER=memory. Like R2, a failed
// upload leaves nothing.
type MemoryStore struct {
	mu       sync.Mutex
	objects  map[string][]byte
	modified map[string]time.Time
	down     bool
	// Now is the clock stamped on what is written (tests set it); time.Now when nil.
	Now func() time.Time
	// FailPut, FailGet, FailStat, FailList and FailDelete make the next calls fail (tests).
	FailPut, FailGet, FailStat, FailList, FailDelete error
}

// NewMemoryStore is an empty store.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{objects: map[string][]byte{}, modified: map[string]time.Time{}}
}

// SetDown makes every call fail (true) or work again (false): the "storage down" of the tests.
func (m *MemoryStore) SetDown(down bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.down = down
}

// IsDown tells whether the store is set down.
func (m *MemoryStore) IsDown() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.down
}

func (m *MemoryStore) Put(ctx context.Context, key string, r io.Reader, _ int64, _ ...PutOption) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	if m.IsDown() || ctx.Value(downKey{}) != nil {
		return ErrDown
	}
	if m.FailPut != nil {
		return m.FailPut
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.objects[key] = data
	m.modified[key] = m.now()
	return nil
}

func (m *MemoryStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	if m.IsDown() || ctx.Value(downKey{}) != nil {
		return nil, ErrDown
	}
	if m.FailGet != nil {
		return nil, m.FailGet
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	data, ok := m.objects[key]
	if !ok {
		return nil, ErrNotFound
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

func (m *MemoryStore) Stat(ctx context.Context, key string) (Object, error) {
	if m.IsDown() || ctx.Value(downKey{}) != nil {
		return Object{}, ErrDown
	}
	if m.FailStat != nil {
		return Object{}, m.FailStat
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	data, ok := m.objects[key]
	if !ok {
		return Object{}, ErrNotFound
	}
	return Object{Key: key, Size: int64(len(data))}, nil
}

func (m *MemoryStore) List(ctx context.Context, prefix string) ([]Object, error) {
	if m.IsDown() || ctx.Value(downKey{}) != nil {
		return nil, ErrDown
	}
	if m.FailList != nil {
		return nil, m.FailList
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Object
	for k, v := range m.objects {
		if strings.HasPrefix(k, prefix) {
			out = append(out, Object{Key: k, Size: int64(len(v)), Modified: m.modified[k]})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out, nil
}

func (m *MemoryStore) Delete(ctx context.Context, key string) error {
	if m.IsDown() || ctx.Value(downKey{}) != nil {
		return ErrDown
	}
	if m.FailDelete != nil {
		return m.FailDelete
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.objects, key)
	delete(m.modified, key)
	return nil
}

// Bytes returns an object's content (tests).
func (m *MemoryStore) Bytes(key string) ([]byte, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	b, ok := m.objects[key]
	return b, ok
}

// SetObject puts raw bytes under a key (tests).
func (m *MemoryStore) SetObject(key string, data []byte) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.objects[key] = data
	m.modified[key] = m.now()
}

// SetModified changes when an object was written (tests of the sweep).
func (m *MemoryStore) SetModified(key string, at time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.modified[key] = at
}

// now is called with the lock held.
func (m *MemoryStore) now() time.Time {
	if m.Now != nil {
		return m.Now()
	}
	return time.Now()
}
