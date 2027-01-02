package ratelimit

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

var ok204 = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })

// send makes one request as `person` from `remote`.
func send(h http.Handler, remote, person string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/", nil)
	r.RemoteAddr = remote
	r = r.WithContext(context.WithValue(r.Context(), personKey{}, person))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

type personKey struct{}

func testWho(ctx context.Context) (string, bool) {
	p, _ := ctx.Value(personKey{}).(string)
	return p, p != ""
}

func TestMiddleware_AnIPv6CountsByItsSlash64AndAnIPv4Whole(t *testing.T) {
	h := Middleware(New(1, time.Minute), httpx.NewResponder(noopRecorder{}), 0)(ok204)

	require.Equal(t, 204, send(h, "[2001:db8:1:2::1]:1", "").Code)
	require.Equal(t, 429, send(h, "[2001:db8:1:2:ffff:ffff:ffff:ffff]:1", "").Code, "same /64")
	require.Equal(t, 204, send(h, "[2001:db8:1:3::1]:1", "").Code, "another /64")

	require.Equal(t, 204, send(h, "203.0.113.9:1", "").Code)
	require.Equal(t, 429, send(h, "[::ffff:203.0.113.9]:1", "").Code, "the same IPv4 written as IPv6")
	require.Equal(t, 204, send(h, "203.0.113.10:1", "").Code, "an IPv4 counts whole")

	for i := 0; i < 3; i++ {
		require.Equal(t, 204, send(h, "[::1]:1", "").Code)
		require.Equal(t, 204, send(h, "[::ffff:127.0.0.1]:1", "").Code, "loopback is never limited")
	}
}

func TestLimiter_NeverGrowsPastTheMaximumAndSweepsOnceASecond(t *testing.T) {
	l := New(1, time.Minute)
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	l.now = func() time.Time { return now }
	for i := 0; i < maxClients; i++ {
		l.clients[strconv.Itoa(i)] = &window{start: now, count: 1}
	}

	for i := 0; i < 2; i++ {
		ok, _ := l.Allow("new")
		require.True(t, ok, "a full table lets a new client pass without counting it")
	}
	require.Len(t, l.clients, maxClients)
	ok, _ := l.Allow("0")
	require.False(t, ok, "who is in the table stays limited")

	l.clients["1"].start = now.Add(-2 * time.Minute) // expires after the sweep of this second
	for i := 0; i < 1000; i++ {
		l.Allow("more" + strconv.Itoa(i))
	}
	require.Contains(t, l.clients, "1", "1000 new clients in the same second do not walk the table again")

	now = now.Add(time.Second)
	l.Allow("later")
	require.NotContains(t, l.clients, "1")
	require.Contains(t, l.clients, "later")
	require.Len(t, l.clients, maxClients)
}

func TestPerPerson_HourAndDayOfEachPerson(t *testing.T) {
	h := PerPerson(httpx.NewResponder(noopRecorder{}), 0, testWho, 120, 400)(ok204)
	for i := 0; i < 120; i++ {
		require.Equal(t, 204, send(h, "203.0.113.9:1", "ana").Code)
	}
	blocked := send(h, "198.51.100.1:1", "ana")
	require.Equal(t, 429, blocked.Code, "the 121st, from any address")
	require.Contains(t, blocked.Body.String(), "too_many_requests")
	require.NotEmpty(t, blocked.Header().Get("Retry-After"))
	require.Equal(t, 204, send(h, "203.0.113.9:1", "beto").Code, "another person on the same address")
	require.Equal(t, 204, send(h, "127.0.0.1:1", "ana").Code, "loopback is never limited")
	require.Equal(t, 204, send(h, "203.0.113.9:1", "").Code, "no person: the session guard answers that, not the limit")

	// The day's window alone.
	day := PerPerson(httpx.NewResponder(noopRecorder{}), 0, testWho, 0, 2)(ok204)
	require.Equal(t, 204, send(day, "203.0.113.9:1", "ana").Code)
	require.Equal(t, 204, send(day, "203.0.113.9:1", "ana").Code)
	refused := send(day, "203.0.113.9:1", "ana")
	require.Equal(t, 429, refused.Code)
	wait, err := strconv.Atoi(refused.Header().Get("Retry-After"))
	require.NoError(t, err)
	require.Greater(t, wait, int(time.Hour.Seconds()))

	require.Nil(t, PerPerson(httpx.NewResponder(noopRecorder{}), 0, testWho, 0, 0), "0 turns it off")
}

// hold starts a request that stays inside the handler until the returned function is called.
func hold(mw func(http.Handler) http.Handler, person string) (release func() int) {
	entered, leave, done := make(chan struct{}), make(chan struct{}), make(chan int)
	h := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(entered)
		<-leave
		w.WriteHeader(http.StatusNoContent)
	}))
	go func() { done <- send(h, "203.0.113.9:1", person).Code }()
	select {
	case <-entered:
	case code := <-done:
		return func() int { return code }
	}
	return func() int { close(leave); return <-done }
}

func TestAtOnce_ThreePerPersonAndATotal(t *testing.T) {
	mw := AtOnce(httpx.NewResponder(noopRecorder{}), 0, testWho, 3, 4)
	now := mw(ok204)
	var held []func() int
	for i := 0; i < 3; i++ {
		held = append(held, hold(mw, "ana"))
	}
	fourth := send(now, "203.0.113.9:1", "ana")
	require.Equal(t, 429, fourth.Code)
	require.Contains(t, fourth.Body.String(), "too_many_requests")
	require.NotEmpty(t, fourth.Header().Get("Retry-After"))
	require.Equal(t, 204, send(now, "127.0.0.1:1", "ana").Code, "loopback is never limited")

	held = append(held, hold(mw, "beto")) // the 4th of the whole process
	full := send(now, "203.0.113.9:1", "carla")
	require.Equal(t, 503, full.Code)
	require.Contains(t, full.Body.String(), "server_busy")
	require.NotEmpty(t, full.Header().Get("Retry-After"))

	require.Equal(t, 204, held[0]())
	require.Equal(t, 204, send(now, "203.0.113.9:1", "ana").Code, "one finished, the next gets in")
	for _, release := range held[1:] {
		require.Equal(t, 204, release())
	}

	require.Nil(t, AtOnce(httpx.NewResponder(noopRecorder{}), 0, testWho, 0, 0), "0 turns it off")
}

func TestAtOnce_ThePlaceIsGivenBackWhenTheHandlerPanics(t *testing.T) {
	mw := AtOnce(httpx.NewResponder(noopRecorder{}), 0, testWho, 1, 1)
	boom := mw(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }))
	require.Panics(t, func() { send(boom, "203.0.113.9:1", "ana") })
	require.Equal(t, 204, send(mw(ok204), "203.0.113.9:1", "ana").Code)
}

func TestAtOnce_EachLimitAlone(t *testing.T) {
	responder := httpx.NewResponder(noopRecorder{})
	onlyTotal := AtOnce(responder, 0, testWho, 0, 1)
	release := hold(onlyTotal, "ana")
	require.Equal(t, 503, send(onlyTotal(ok204), "203.0.113.9:1", "beto").Code)
	release()
	onlyPerson := AtOnce(responder, 0, testWho, 1, 0)
	a, b := hold(onlyPerson, "ana"), hold(onlyPerson, "beto")
	require.Equal(t, 429, send(onlyPerson(ok204), "203.0.113.9:1", "ana").Code)
	require.Equal(t, 204, a())
	require.Equal(t, 204, b())
}

func TestChain(t *testing.T) {
	require.Nil(t, Chain(nil, nil))
	var order []string
	mark := func(name string) func(http.Handler) http.Handler {
		return func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				order = append(order, name)
				next.ServeHTTP(w, r)
			})
		}
	}
	send(Chain(mark("first"), nil, mark("second"))(ok204), "203.0.113.9:1", "")
	require.Equal(t, []string{"first", "second"}, order)
}

func TestAtOnce_FinishingOneGivesBackOnlyThatPlace(t *testing.T) {
	p := &places{perPerson: 2, held: map[string]int{}}
	require.Zero(t, p.take("ana"))
	require.Zero(t, p.take("ana"))
	p.giveBack("ana")
	require.Zero(t, p.take("ana"), "one place came back")
	require.Equal(t, http.StatusTooManyRequests, p.take("ana"), "and only one")
	p.giveBack("ana")
	p.giveBack("ana")
	require.Empty(t, p.held, "nobody running leaves nothing in memory")
	require.Zero(t, p.busy)
}

func TestPerPerson_ALimitOfOneIsALimitAndLocalNeverCounts(t *testing.T) {
	for _, h := range []http.Handler{
		PerPerson(httpx.NewResponder(noopRecorder{}), 0, testWho, 1, 0)(ok204),
		PerPerson(httpx.NewResponder(noopRecorder{}), 0, testWho, 0, 1)(ok204),
	} {
		for i := 0; i < 3; i++ {
			require.Equal(t, 204, send(h, "127.0.0.1:1", "ana").Code)
		}
		require.Equal(t, 204, send(h, "203.0.113.9:1", "ana").Code)
		require.Equal(t, 429, send(h, "203.0.113.9:1", "ana").Code)
	}
}

func TestLimiter_TheWindowEndsExactlyAtItsSpan(t *testing.T) {
	l := New(1, time.Minute)
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	l.now = func() time.Time { return now }
	h := Middleware(l, httpx.NewResponder(noopRecorder{}), 0)(ok204)
	require.Equal(t, 204, send(h, "203.0.113.9:1", "").Code)
	require.Equal(t, "61", send(h, "203.0.113.9:1", "").Header().Get("Retry-After"), "the seconds left, rounded up")
	now = now.Add(time.Minute)
	l.sweep(now)
	require.Empty(t, l.clients)
	require.Equal(t, 204, send(h, "203.0.113.9:1", "").Code)
	now = now.Add(time.Minute)
	require.Equal(t, 204, send(h, "203.0.113.9:1", "").Code)
}
