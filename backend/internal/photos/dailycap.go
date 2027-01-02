package photos

import (
	"fmt"
	"sync"
	"time"
)

// ErrDailyLimit is an upload refused because the whole app already sent its daily most to the bucket (specs/114). It is an
// ErrStorageUnavailable, so the caller answers the same 503; only it is not written to error_logs (anyone could fill the
// table), the one warning of the day is enough.
var ErrDailyLimit = fmt.Errorf("daily upload limit reached: %w", ErrStorageUnavailable)

// dailyCap counts the bytes sent to the bucket in the current UTC day. In memory and per process.
type dailyCap struct {
	mu          sync.Mutex
	limit, used int64
	day         time.Time
	warned      bool
	reporter    FailureReporter
}

// take counts n bytes in the day of now. ok = they fit; warn = it is the first refusal of that day.
func (c *dailyCap) take(now time.Time, n int64) (day time.Time, ok, warn bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	day = now.UTC().Truncate(24 * time.Hour)
	if !day.Equal(c.day) {
		c.day, c.used, c.warned = day, 0, false
	}
	if c.used+n > c.limit {
		warn = !c.warned
		c.warned = true
		return day, false, warn
	}
	c.used += n
	return day, true, false
}

// giveBack uncounts the bytes of an upload that failed, unless their day is already over.
func (c *dailyCap) giveBack(day time.Time, n int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if day.Equal(c.day) {
		c.used -= n
	}
}

// WithDailyLimit caps what the whole app sends to the bucket each UTC day; 0 or less leaves it without a cap. Safe on nil.
func (s *Service) WithDailyLimit(bytes int64, reporter FailureReporter) *Service {
	if s != nil && bytes > 0 {
		s.cap = &dailyCap{limit: bytes, reporter: reporter}
	}
	return s
}

// reserve counts an upload of n bytes against the daily cap before it happens. The returned function gives them back.
func (s *Service) reserve(n int64) (giveBack func(), err error) {
	if s.cap == nil {
		return func() {}, nil
	}
	day, ok, warn := s.cap.take(s.now(), n)
	if warn {
		s.cap.reporter.Report("daily-limit", "photo uploads stopped: the daily limit of the bucket was reached", nil)
	}
	if !ok {
		return nil, ErrDailyLimit
	}
	return func() { s.cap.giveBack(day, n) }, nil
}
