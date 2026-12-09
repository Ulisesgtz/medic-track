// Package doctorlink is the read-only link a family gives a doctor (specs/105-liga-del-pediatra): it names ONE child and some of
// the sections of the record, works without an account until it expires or the family cuts it, and the app only shows what was
// recorded. The link's identifier is made by internal/securetoken and only its SHA-256 is stored.
package doctorlink

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	// MaxActivePerChild is how many links of one child can be in force (not cut, not expired) at once.
	MaxActivePerChild = 5
	// NoteMaxLen is the longest private note (in characters) the family can write on a link.
	NoteMaxLen = 60
)

var (
	ErrInvalidSections = errors.New("doctor link: sections must be one to four different known sections")
	ErrInvalidValidity = errors.New("doctor link: validity must be 24h, 7d or 30d")
	ErrInvalidNote     = errors.New("doctor link: the note is too long")
	// ErrLimit: the child already has MaxActivePerChild links in force.
	ErrLimit = errors.New("doctor link: too many links in force")
	// ErrNotFound: no such link for that child.
	ErrNotFound = errors.New("doctor link: not found")
	// ErrEnded: the link already expired, so it can't be cut.
	ErrEnded = errors.New("doctor link: already ended")
	// ErrUnavailable is the one answer for every reason a link doesn't open (unknown, cut, expired, child hidden, account being
	// deleted, free plan): the person holding it can't tell which, and so can't probe for one.
	ErrUnavailable = errors.New("doctor link: unavailable")
)

// Section is a part of the child's record a link can show.
type Section string

const (
	SectionConsultations Section = "consultations"
	SectionRecord        Section = "record"
	SectionVaccinations  Section = "vaccinations"
	SectionGrowth        Section = "growth"
)

var knownSections = map[Section]bool{
	SectionConsultations: true, SectionRecord: true, SectionVaccinations: true, SectionGrowth: true,
}

// ParseSections reads the sections a request asks for: one to four, each of the closed list, none repeated.
func ParseSections(in []string) ([]Section, error) {
	if len(in) < 1 || len(in) > len(knownSections) {
		return nil, ErrInvalidSections
	}
	seen := map[Section]bool{}
	out := make([]Section, 0, len(in))
	for _, raw := range in {
		s := Section(raw)
		if !knownSections[s] || seen[s] {
			return nil, ErrInvalidSections
		}
		seen[s] = true
		out = append(out, s)
	}
	return out, nil
}

// Validity is how long a link works, from a closed list.
type Validity string

const (
	Validity24h Validity = "24h"
	Validity7d  Validity = "7d"
	Validity30d Validity = "30d"
)

var validityDurations = map[Validity]time.Duration{
	Validity24h: 24 * time.Hour,
	Validity7d:  7 * 24 * time.Hour,
	Validity30d: 30 * 24 * time.Hour,
}

// ParseValidity reads the validity a request asks for.
func ParseValidity(in string) (Validity, error) {
	v := Validity(in)
	if _, ok := validityDurations[v]; !ok {
		return "", ErrInvalidValidity
	}
	return v, nil
}

// Duration is how long a link with this validity works.
func (v Validity) Duration() time.Duration { return validityDurations[v] }

// NormalizeNote trims the note; a blank one is no note (nil); more than NoteMaxLen characters is refused.
func NormalizeNote(in *string) (*string, error) {
	if in == nil {
		return nil, nil
	}
	note := strings.TrimSpace(*in)
	if note == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(note) > NoteMaxLen {
		return nil, ErrInvalidNote
	}
	return &note, nil
}

// Link is a doctor's link as the family sees it. The identifier is never part of it (it exists in the clear only when created).
type Link struct {
	ID           uuid.UUID
	ChildID      uuid.UUID
	Sections     []Section
	Note         *string
	CreatedAt    time.Time
	ExpiresAt    time.Time
	LastOpenedAt *time.Time
	RevokedAt    *time.Time
	// CreatedBy is the first name of the account that made it, nil if that account is gone.
	CreatedBy *string
}

// LinkState is derived, never stored.
type LinkState string

const (
	StateActive  LinkState = "active"
	StateRevoked LinkState = "revoked"
	StateExpired LinkState = "expired"
)

// State of a link at now: cut wins over expired; otherwise expired once expires_at is reached.
func State(l Link, now time.Time) LinkState {
	switch {
	case l.RevokedAt != nil:
		return StateRevoked
	case !l.ExpiresAt.After(now):
		return StateExpired
	default:
		return StateActive
	}
}

// EndedAt is when a link that is no longer in force stopped working: when it was cut, or when it expired.
func (l Link) EndedAt() time.Time {
	if l.RevokedAt != nil {
		return *l.RevokedAt
	}
	return l.ExpiresAt
}

// Opened is what a valid link gives the viewer: the child it names, the sections it shows and when it stops working.
type Opened struct {
	ChildID   uuid.UUID
	Sections  []Section
	ExpiresAt time.Time
}

// Listing is the family's list for a child: the links in force (newest first) and those that ended recently (latest end first).
type Listing struct {
	Active   []Link
	Previous []Link
}
