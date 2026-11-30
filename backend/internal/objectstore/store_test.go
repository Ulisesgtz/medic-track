package objectstore

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// fakeS3 is the smallest S3 the client needs: multipart upload, get/head, list (v2) and delete, all in one bucket.
type fakeS3 struct {
	mu       sync.Mutex
	objects  map[string][]byte
	parts    map[string]map[int][]byte
	failAll  bool
	failNext int // the next N requests answer 500
}

func newFakeS3() *fakeS3 {
	return &fakeS3{objects: map[string][]byte{}, parts: map[string]map[int][]byte{}}
}

func (f *fakeS3) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.failNext > 0 {
		f.failNext--
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	if f.failAll {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = io.WriteString(w, `<Error><Code>InternalError</Code><Message>boom</Message></Error>`)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/")
	bucket, key, _ := strings.Cut(path, "/")
	_ = bucket
	q := r.URL.Query()
	switch {
	case r.Method == http.MethodGet && key == "" && q.Get("list-type") == "2":
		type content struct {
			Key  string `xml:"Key"`
			Size int64  `xml:"Size"`
		}
		type result struct {
			XMLName  xml.Name  `xml:"ListBucketResult"`
			Name     string    `xml:"Name"`
			Prefix   string    `xml:"Prefix"`
			KeyCount int       `xml:"KeyCount"`
			Contents []content `xml:"Contents"`
		}
		res := result{Name: bucket, Prefix: q.Get("prefix")}
		var ks []string
		for k := range f.objects {
			if strings.HasPrefix(k, q.Get("prefix")) {
				ks = append(ks, k)
			}
		}
		sort.Strings(ks)
		for _, k := range ks {
			res.Contents = append(res.Contents, content{Key: k, Size: int64(len(f.objects[k]))})
		}
		res.KeyCount = len(res.Contents)
		w.Header().Set("Content-Type", "application/xml")
		_ = xml.NewEncoder(w).Encode(res)
	case r.Method == http.MethodPost && q.Has("uploads"):
		id := fmt.Sprintf("up%d", len(f.parts)+1)
		f.parts[id] = map[int][]byte{}
		_, _ = fmt.Fprintf(w, `<InitiateMultipartUploadResult><Bucket>%s</Bucket><Key>%s</Key><UploadId>%s</UploadId></InitiateMultipartUploadResult>`, bucket, key, id)
	case r.Method == http.MethodPut && q.Get("uploadId") != "":
		var n int
		_, _ = fmt.Sscan(q.Get("partNumber"), &n)
		b, _ := io.ReadAll(r.Body)
		f.parts[q.Get("uploadId")][n] = b
		w.Header().Set("ETag", fmt.Sprintf(`"etag%d"`, n))
	case r.Method == http.MethodPost && q.Get("uploadId") != "":
		parts := f.parts[q.Get("uploadId")]
		var nums []int
		for n := range parts {
			nums = append(nums, n)
		}
		sort.Ints(nums)
		var buf bytes.Buffer
		for _, n := range nums {
			buf.Write(parts[n])
		}
		f.objects[key] = buf.Bytes()
		_, _ = fmt.Fprintf(w, `<CompleteMultipartUploadResult><Bucket>%s</Bucket><Key>%s</Key><ETag>"done"</ETag></CompleteMultipartUploadResult>`, bucket, key)
	case r.Method == http.MethodDelete && q.Get("uploadId") != "":
		w.WriteHeader(http.StatusNoContent)
	case r.Method == http.MethodPut:
		b, _ := io.ReadAll(r.Body)
		f.objects[key] = b
		w.Header().Set("ETag", `"single"`)
	case r.Method == http.MethodGet || r.Method == http.MethodHead:
		b, ok := f.objects[key]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			if r.Method == http.MethodGet {
				_, _ = io.WriteString(w, `<Error><Code>NoSuchKey</Code><Message>no</Message></Error>`)
			}
			return
		}
		w.Header().Set("Content-Length", fmt.Sprint(len(b)))
		w.Header().Set("ETag", `"x"`)
		w.Header().Set("Last-Modified", time.Now().UTC().Format(http.TimeFormat))
		if r.Method == http.MethodGet {
			_, _ = w.Write(b)
		}
	case r.Method == http.MethodDelete:
		delete(f.objects, key)
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusNotImplemented)
	}
}

func fakeStore(t *testing.T) (*R2, *fakeS3) {
	t.Helper()
	fake := newFakeS3()
	srv := httptest.NewTLSServer(fake)
	t.Cleanup(srv.Close)
	u, _ := url.Parse(srv.URL)
	s, err := newS3(u.Host, "AK", "SK", "peditrack-backups", RetryPolicy{Tries: 3, Wait: time.Millisecond}, srv.Client().Transport)
	require.NoError(t, err)
	return s, fake
}

func put(t *testing.T, s Store, key, body string) {
	t.Helper()
	require.NoError(t, s.Put(context.Background(), key, strings.NewReader(body), int64(len(body))))
}

func TestR2_PutGetStatListDelete(t *testing.T) {
	s, fake := fakeStore(t)
	ctx := context.Background()

	put(t, s, "dev/a", "age-encryption.org/v1 …")
	require.NoError(t, s.Put(ctx, "dev/streamed", strings.NewReader("streamed"), -1, WithMetadata(map[string]string{"env": "dev"})))
	put(t, s, "prod/b", "p")

	list, err := s.List(ctx, "dev/")
	require.NoError(t, err)
	require.Equal(t, []Object{{Key: "dev/a", Size: int64(len("age-encryption.org/v1 …"))}, {Key: "dev/streamed", Size: 8}}, list)

	info, err := s.Stat(ctx, "dev/streamed")
	require.NoError(t, err)
	require.EqualValues(t, 8, info.Size)
	_, err = s.Stat(ctx, "dev/none")
	require.ErrorIs(t, err, ErrNotFound)

	r, err := s.Get(ctx, "dev/a")
	require.NoError(t, err)
	b, _ := io.ReadAll(r)
	_ = r.Close()
	require.Equal(t, "age-encryption.org/v1 …", string(b))

	_, err = s.Get(ctx, "dev/none")
	require.ErrorIs(t, err, ErrNotFound)

	require.NoError(t, s.Delete(ctx, "dev/a"))
	require.NoError(t, s.Delete(ctx, "dev/streamed"))
	list, err = s.List(ctx, "dev/")
	require.NoError(t, err)
	require.Empty(t, list)

	fake.failAll = true
	err = s.Put(ctx, "dev/x", strings.NewReader("x"), 1)
	require.Error(t, err)
	require.NotContains(t, err.Error(), "boom", "the storage's own text never comes back")
	_, err = s.List(ctx, "")
	require.Error(t, err)
	require.Error(t, s.Delete(ctx, "dev/x"))
	_, err = s.Stat(ctx, "dev/x")
	require.Error(t, err)
	require.NotErrorIs(t, err, ErrNotFound, "a storage failure is not a missing object")
	_, err = s.Get(ctx, "dev/x")
	require.Error(t, err)
	require.NotErrorIs(t, err, ErrNotFound)
}

func TestSleepCtx(t *testing.T) {
	require.True(t, sleepCtx(context.Background(), time.Millisecond))
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	require.False(t, sleepCtx(ctx, time.Hour))
}

func TestR2_GetGivesUpWhenCanceled(t *testing.T) {
	s, fake := fakeStore(t)
	fake.failAll = true
	s.policy.Wait = time.Hour
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := s.Get(ctx, "dev/none")
	require.Error(t, err)
	require.False(t, errors.Is(err, context.Canceled), "a fixed message, not the client's error")
}

func TestR2_RetriesADownloadThatFailedOnce(t *testing.T) {
	s, fake := fakeStore(t)
	put(t, s, "p/x", "hello")
	fake.failNext = 1
	r, err := s.Get(context.Background(), "p/x")
	require.NoError(t, err)
	_ = r.Close()
}

func TestR2Endpoint(t *testing.T) {
	require.Equal(t, "acc.r2.cloudflarestorage.com", R2Endpoint("acc"))
	s, err := NewR2("acc", "AK", "SK", "bucket", RetryPolicy{})
	require.NoError(t, err)
	require.Equal(t, 1, s.policy.Tries, "at least one try")
}

func TestCopy(t *testing.T) {
	ctx := context.Background()
	src, dst := NewMemoryStore(), NewMemoryStore()
	src.SetObject("p/a", []byte("sealed"))
	require.NoError(t, Copy(ctx, dst, src, "p/a", "photos/dev/p/a"))
	b, ok := dst.Bytes("photos/dev/p/a")
	require.True(t, ok)
	require.Equal(t, "sealed", string(b))
	require.ErrorIs(t, Copy(ctx, dst, src, "p/none", "x"), ErrNotFound)
	src.FailGet = errors.New("boom")
	require.Error(t, Copy(ctx, dst, src, "p/a", "y"))
	src.FailGet = nil
	dst.FailPut = errors.New("boom")
	require.Error(t, Copy(ctx, dst, src, "p/a", "z"))
}

func TestMemoryStore(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryStore()
	put(t, m, "dev/a", "abc")
	m.SetObject("prod/b", []byte("x"))
	list, err := m.List(ctx, "dev/")
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, "dev/a", list[0].Key)
	require.EqualValues(t, 3, list[0].Size)
	require.False(t, list[0].Modified.IsZero(), "it says when it was written")
	info, err := m.Stat(ctx, "dev/a")
	require.NoError(t, err)
	require.EqualValues(t, 3, info.Size)
	_, err = m.Stat(ctx, "nope")
	require.ErrorIs(t, err, ErrNotFound)
	r, err := m.Get(ctx, "dev/a")
	require.NoError(t, err)
	b, _ := io.ReadAll(r)
	require.Equal(t, "abc", string(b))
	_, err = m.Get(ctx, "nope")
	require.ErrorIs(t, err, ErrNotFound)
	require.NoError(t, m.Delete(ctx, "dev/a"))
	_, ok := m.Bytes("dev/a")
	require.False(t, ok)

	boom := errors.New("boom")
	m.FailPut, m.FailGet, m.FailStat, m.FailList, m.FailDelete = boom, boom, boom, boom, boom
	require.ErrorIs(t, m.Put(ctx, "dev/c", strings.NewReader("abc"), 3), boom)
	_, ok = m.Bytes("dev/c")
	require.False(t, ok, "a failed upload leaves nothing")
	_, err = m.Get(ctx, "prod/b")
	require.ErrorIs(t, err, boom)
	_, err = m.Stat(ctx, "prod/b")
	require.ErrorIs(t, err, boom)
	_, err = m.List(ctx, "")
	require.ErrorIs(t, err, boom)
	require.ErrorIs(t, m.Delete(ctx, "prod/b"), boom)
	require.Error(t, m.Put(ctx, "dev/d", errReader{}, 3))
}

func TestMemoryStore_ModifiedFollowsItsClock(t *testing.T) {
	m := NewMemoryStore()
	when := time.Date(2026, 11, 1, 10, 0, 0, 0, time.UTC)
	m.Now = func() time.Time { return when }
	put(t, m, "a", "x")
	m.SetObject("b", []byte("y"))
	m.SetModified("b", when.Add(-48*time.Hour))
	list, err := m.List(context.Background(), "")
	require.NoError(t, err)
	require.Equal(t, when, list[0].Modified)
	require.Equal(t, when.Add(-48*time.Hour), list[1].Modified)
}

func TestMemoryStore_Down(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryStore()
	put(t, m, "a", "x")
	m.SetDown(true)
	require.True(t, m.IsDown())
	require.ErrorIs(t, m.Put(ctx, "b", strings.NewReader("x"), 1), ErrDown)
	_, err := m.Get(ctx, "a")
	require.ErrorIs(t, err, ErrDown)
	_, err = m.Stat(ctx, "a")
	require.ErrorIs(t, err, ErrDown)
	_, err = m.List(ctx, "")
	require.ErrorIs(t, err, ErrDown)
	require.ErrorIs(t, m.Delete(ctx, "a"), ErrDown)
	m.SetDown(false)
	_, err = m.Get(ctx, "a")
	require.NoError(t, err)
}

type errReader struct{}

func (errReader) Read([]byte) (int, error) { return 0, errors.New("read failed") }

func TestMemoryStore_DownOnlyForAContextThatAsksForIt(t *testing.T) {
	m := NewMemoryStore()
	put(t, m, "a", "x")
	down := WithDown(context.Background())

	require.ErrorIs(t, m.Put(down, "b", strings.NewReader("x"), 1), ErrDown)
	_, err := m.Get(down, "a")
	require.ErrorIs(t, err, ErrDown)
	_, err = m.Stat(down, "a")
	require.ErrorIs(t, err, ErrDown)
	_, err = m.List(down, "")
	require.ErrorIs(t, err, ErrDown)
	require.ErrorIs(t, m.Delete(down, "a"), ErrDown)

	// Anything else, at the same moment, finds the bucket as it was.
	_, err = m.Get(context.Background(), "a")
	require.NoError(t, err)
	require.False(t, m.IsDown())
}
