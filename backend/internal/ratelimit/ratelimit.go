// Package ratelimit limits how many requests one client address can make in a window (specs/037), and how many files one
// signed-in person can send or download (specs/114). It is in memory and per process: enough to stop a script from
// hammering the public routes, filling the database or running up the traffic bill, without a new service. A deployment
// with several API instances limits each one apart.
package ratelimit

import (
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// maxClients bounds the memory: the table never holds more. A full one is swept of expired windows at most once every
// sweepEvery; while it stays full, a new client passes without being counted (an attack of that size is stopped in front
// of the API, not here).
const (
	maxClients = 100_000
	sweepEvery = time.Second
)

type window struct {
	start time.Time
	count int64
}

// Limiter allows `limit` units (requests, or bytes) per client in each fixed window.
type Limiter struct {
	mu      sync.Mutex
	limit   int64
	span    time.Duration
	now     func() time.Time
	clients map[string]*window
	swept   time.Time // the last sweep of a full table
}

// New returns a Limiter that allows limit requests per client every span.
func New(limit int, span time.Duration) *Limiter {
	return &Limiter{limit: int64(limit), span: span, now: time.Now, clients: map[string]*window{}}
}

// Allow counts one request of key. When it is over the limit it says how long until the window ends.
func (l *Limiter) Allow(key string) (bool, time.Duration) { return l.AllowN(key, 1) }

// AllowN counts n units of key, all or none: a refused request adds nothing.
func (l *Limiter) AllowN(key string, n int64) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	w, ok := l.clients[key]
	if !ok || now.Sub(w.start) >= l.span {
		if !ok && !l.hasRoom(now) {
			return true, 0
		}
		w = &window{start: now}
		l.clients[key] = w
	}
	if w.count+n > l.limit {
		return false, w.start.Add(l.span).Sub(now)
	}
	w.count += n
	return true, 0
}

// hasRoom says whether one more client fits in the table, sweeping a full one if its turn has come.
func (l *Limiter) hasRoom(now time.Time) bool {
	if len(l.clients) >= maxClients && now.Sub(l.swept) >= sweepEvery {
		l.swept = now
		l.sweep(now)
	}
	return len(l.clients) < maxClients
}

func (l *Limiter) sweep(now time.Time) {
	for k, w := range l.clients {
		if now.Sub(w.start) >= l.span {
			delete(l.clients, k)
		}
	}
}

// ClientIP is the address the request really came from. Behind a proxy the client's own X-Forwarded-For can be forged, but
// the proxy appends what it saw at the END of the list: with `hops` trusted proxies, the entry `hops` from the end is the
// client. With no header (a direct connection, local development) it is the connection's address.
func ClientIP(r *http.Request, hops int) string {
	if hops > 0 {
		var entries []string
		for _, h := range r.Header.Values("X-Forwarded-For") {
			for _, e := range strings.Split(h, ",") {
				if e = strings.TrimSpace(e); e != "" {
					entries = append(entries, e)
				}
			}
		}
		if len(entries) > 0 {
			i := len(entries) - hops
			if i < 0 {
				i = 0
			}
			return entries[i]
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// addressKey is what an address counts as: an IPv6 one by its /64 (a single home gets that whole block, so each address
// apart would be no limit at all); an IPv4 one, also when written as ::ffff:a.b.c.d, whole. Anything else, as it came.
func addressKey(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	addr = addr.Unmap()
	if addr.Is4() {
		return addr.String()
	}
	block, _ := addr.Prefix(64) // 64 is always a valid length for an IPv6 address
	return block.String()
}

// isLocal says whether the request is a direct connection from this same machine (the developer's and the E2E suite), never
// limited. With an X-Forwarded-For something stands in front (a proxy or a tunnel), so a local connection proves nothing.
func isLocal(r *http.Request) bool {
	if r.Header.Get("X-Forwarded-For") != "" {
		return false
	}
	addr, err := netip.ParseAddr(ClientIP(r, 0))
	return err == nil && addr.Unmap().IsLoopback()
}

// refuse answers a request over a limit, saying when to try again. NOT written to error_logs: anyone can provoke it, and
// logging it would give a script another way to fill the table.
func refuse(w http.ResponseWriter, responder *httpx.Responder, status int, wait time.Duration, code, message string) {
	w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
	responder.WriteJSONErrorUnlogged(w, status, code, message)
}

func tooMany(w http.ResponseWriter, responder *httpx.Responder, wait time.Duration) {
	refuse(w, responder, http.StatusTooManyRequests, wait, "too_many_requests", "Too many requests, try again in a moment")
}

// Middleware answers 429 (with Retry-After) to a client address over the limiter's limit. Loopback is never limited.
func Middleware(l *Limiter, responder *httpx.Responder, hops int) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !isLocal(r) {
				if ok, wait := l.Allow(addressKey(ClientIP(r, hops))); !ok {
					tooMany(w, responder, wait)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
