package ratelimit

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// Who names the signed-in person of a request (authmw.ClerkUserIDFromContext): the person's limits follow them, not the
// account named by the route nor the address they come from (specs/114). false = nobody to count, the request passes.
type Who func(context.Context) (string, bool)

// busyWait is the Retry-After of a request refused because too many uploads run at once.
const busyWait = 5 * time.Second

// personOf is who the request is counted as; false for a local connection, never limited, or with nobody signed in.
func personOf(r *http.Request, who Who) (string, bool) {
	if isLocal(r) {
		return "", false
	}
	return who(r.Context())
}

// PerPerson answers 429 to a person over perHour requests in an hour or perDay in a day. 0 turns a window off; with both
// off it returns nil.
func PerPerson(responder *httpx.Responder, who Who, perHour, perDay int) func(http.Handler) http.Handler {
	var windows []*Limiter
	if perHour > 0 {
		windows = append(windows, New(perHour, time.Hour))
	}
	if perDay > 0 {
		windows = append(windows, New(perDay, 24*time.Hour))
	}
	if len(windows) == 0 {
		return nil
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if person, ok := personOf(r, who); ok {
				if wait, over := count(windows, person); over {
					tooMany(w, responder, wait)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// count counts one request in every window, stopping at the first that refuses it.
func count(windows []*Limiter, key string) (time.Duration, bool) {
	for _, l := range windows {
		if ok, wait := l.Allow(key); !ok {
			return wait, true
		}
	}
	return 0, false
}

// unknownLength is what a request that does not say its size counts as: the largest body a route with a file takes.
const unknownLength = 14 << 20

// BytesPerDay answers 429 to a person whose request bodies of the day would pass max bytes, so one account cannot spend the
// whole app's daily cap of the bucket. It counts the declared Content-Length (the server reads no more than that); 0 turns
// it off (nil).
func BytesPerDay(responder *httpx.Responder, who Who, max int64) func(http.Handler) http.Handler {
	if max <= 0 {
		return nil
	}
	day := New(0, 24*time.Hour)
	day.limit = max
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if person, ok := personOf(r, who); ok {
				size := r.ContentLength
				if size < 0 {
					size = unknownLength
				}
				if ok, wait := day.AllowN(person, size); !ok {
					tooMany(w, responder, wait)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// places are the requests running right now: how many each person holds and how many there are in all.
type places struct {
	mu               sync.Mutex
	perPerson, total int // 0 = no limit
	held             map[string]int
	busy             int
}

// take sets a place apart for person. It answers 0 when there is one, or the status that refuses it: 429 when the person
// already holds their most, 503 when the whole process does.
func (p *places) take(person string) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.perPerson > 0 && p.held[person] >= p.perPerson {
		return http.StatusTooManyRequests
	}
	if p.total > 0 && p.busy >= p.total {
		return http.StatusServiceUnavailable
	}
	p.held[person]++
	p.busy++
	return 0
}

func (p *places) giveBack(person string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.busy--
	if p.held[person]--; p.held[person] <= 0 {
		delete(p.held, person)
	}
}

// AtOnce lets each person run perPerson requests at the same time and the whole process total of them. The place is taken
// before the handler (and so before the body is read) and given back when it ends, also by a panic. 0 turns a limit off;
// with both off it returns nil.
func AtOnce(responder *httpx.Responder, who Who, perPerson, total int) func(http.Handler) http.Handler {
	if perPerson <= 0 && total <= 0 {
		return nil
	}
	p := &places{perPerson: perPerson, total: total, held: map[string]int{}}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			person, ok := personOf(r, who)
			if !ok {
				next.ServeHTTP(w, r)
				return
			}
			switch p.take(person) {
			case http.StatusTooManyRequests:
				tooMany(w, responder, busyWait)
			case http.StatusServiceUnavailable:
				refuse(w, responder, http.StatusServiceUnavailable, busyWait, "server_busy", "The server is busy, try again in a moment")
			default:
				defer p.giveBack(person)
				next.ServeHTTP(w, r)
			}
		})
	}
}

// Chain joins middlewares, the first one outermost, leaving out the nil ones; nil if there is none.
func Chain(middlewares ...func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	var on []func(http.Handler) http.Handler
	for _, m := range middlewares {
		if m != nil {
			on = append(on, m)
		}
	}
	if len(on) == 0 {
		return nil
	}
	return func(next http.Handler) http.Handler {
		for i := len(on) - 1; i >= 0; i-- {
			next = on[i](next)
		}
		return next
	}
}
