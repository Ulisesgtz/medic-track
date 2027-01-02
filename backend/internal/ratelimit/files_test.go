package ratelimit

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

func defaults(_ string, def int) int { return def }

// sized is a request of `person` that declares n bytes; -1 = it declares nothing (chunked).
func sized(h http.Handler, person string, n int64) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/", io.NopCloser(strings.NewReader("x")))
	r.ContentLength = n
	r.RemoteAddr = "203.0.113.9:1"
	r = r.WithContext(context.WithValue(r.Context(), personKey{}, person))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func TestLoopbackWithAForwardedForIsLimited(t *testing.T) {
	responder := httpx.NewResponder(noopRecorder{})
	byIP := Middleware(New(1, time.Minute), responder, 1)(ok204)
	byPerson := PerPerson(responder, testWho, 1, 0)(ok204)
	for name, h := range map[string]http.Handler{"ip": byIP, "person": byPerson} {
		call := func(remote, forwarded string) int {
			r := httptest.NewRequest(http.MethodGet, "/", nil)
			r.RemoteAddr = remote
			if forwarded != "" {
				r.Header.Set("X-Forwarded-For", forwarded)
			}
			r = r.WithContext(context.WithValue(r.Context(), personKey{}, "ana"))
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, r)
			return rec.Code
		}
		require.Equal(t, 204, call("127.0.0.1:1", "127.0.0.1"), name)
		require.Equal(t, 429, call("127.0.0.1:1", "127.0.0.1"), name+": something is in front: counted")
		require.Equal(t, 204, call("127.0.0.1:1", ""), name+": a direct local connection is not")
		require.Equal(t, 204, call("[::1]:1", ""), name)
	}
	// From outside, a forwarded 127.0.0.1 is no way out either.
	require.Equal(t, 204, send(byPerson, "203.0.113.9:1", "beto").Code)
	require.Equal(t, 429, send(byPerson, "203.0.113.9:1", "beto").Code)
}

func TestFileLimits_Defaults(t *testing.T) {
	limits := func(env func(string, int) int) FileLimits {
		return NewFileLimits(httpx.NewResponder(noopRecorder{}), testWho, env)
	}
	only := func(name string) func(string, int) int {
		return func(asked string, def int) int {
			if asked == name {
				return def
			}
			return 0
		}
	}

	t.Run("12 downloads at once per person and 60 in all", func(t *testing.T) {
		mw := limits(defaults).Download
		var held []func() int
		for i := 0; i < 12; i++ {
			held = append(held, hold(mw, "ana"))
		}
		require.Equal(t, 429, send(mw(ok204), "203.0.113.9:1", "ana").Code)
		for _, person := range []string{"b", "c", "d", "e"} {
			for i := 0; i < 12; i++ {
				held = append(held, hold(mw, person))
			}
		}
		require.Equal(t, 503, send(mw(ok204), "203.0.113.9:1", "f").Code)
		for _, release := range held {
			require.Equal(t, 204, release())
		}
	})
	t.Run("4000 downloads a day", func(t *testing.T) {
		h := limits(only("FILE_DOWNLOADS_PER_DAY")).Download(ok204)
		for i := 0; i < 4000; i++ {
			require.Equal(t, 204, send(h, "203.0.113.9:1", "ana").Code)
		}
		require.Equal(t, 429, send(h, "203.0.113.9:1", "ana").Code)
	})
	t.Run("1 GiB uploaded a day", func(t *testing.T) {
		h := limits(only("UPLOAD_MB_PER_DAY_PER_PERSON")).Upload(ok204)
		require.Equal(t, 204, sized(h, "ana", 1<<30-1).Code)
		require.Equal(t, 204, sized(h, "ana", 1).Code)
		require.Equal(t, 429, sized(h, "ana", 1).Code)
		require.Equal(t, 204, sized(h, "beto", 1).Code)
	})
	t.Run("all off", func(t *testing.T) {
		off := limits(func(string, int) int { return 0 })
		require.Nil(t, off.Upload)
		require.Nil(t, off.Download)
		require.Nil(t, off.Export)
	})
	t.Run("the other defaults", func(t *testing.T) {
		got := map[string]int{}
		limits(func(name string, def int) int { got[name] = def; return def })
		require.Equal(t, map[string]int{
			"UPLOADS_PER_HOUR": 120, "UPLOADS_PER_DAY": 400, "UPLOADS_AT_ONCE_PER_PERSON": 3, "UPLOADS_AT_ONCE": 40,
			"UPLOAD_MB_PER_DAY_PER_PERSON": 1024, "FILE_DOWNLOADS_PER_HOUR": 600, "FILE_DOWNLOADS_PER_DAY": 4000,
			"DOWNLOADS_AT_ONCE_PER_PERSON": 12, "DOWNLOADS_AT_ONCE": 60, "DATA_EXPORTS_PER_HOUR": 3, "DATA_EXPORTS_PER_DAY": 6,
		}, got)
	})
}

func TestBytesPerDay(t *testing.T) {
	responder := httpx.NewResponder(noopRecorder{})
	const mib = 1 << 20
	h := BytesPerDay(responder, testWho, 30*mib)(ok204)

	require.Equal(t, 204, sized(h, "ana", -1).Code, "unknown length counts as 14 MiB")
	require.Equal(t, 204, sized(h, "ana", -1).Code)
	require.Equal(t, 204, sized(h, "ana", 2*mib).Code, "exactly the most")
	refused := sized(h, "ana", 1)
	require.Equal(t, 429, refused.Code)
	require.Contains(t, refused.Body.String(), "too_many_requests")
	wait, err := strconv.Atoi(refused.Header().Get("Retry-After"))
	require.NoError(t, err)
	require.Greater(t, wait, int((23 * time.Hour).Seconds()))

	require.Equal(t, 429, sized(h, "beto", 31*mib).Code, "one request over the most is refused too")
	require.Equal(t, 204, sized(h, "beto", 30*mib).Code, "and a refused one adds nothing")
	for i := 0; i < 3; i++ {
		require.Equal(t, 204, send(h, "127.0.0.1:1", "ana").Code, "loopback is never limited")
	}
	require.Nil(t, BytesPerDay(responder, testWho, 0))
}
