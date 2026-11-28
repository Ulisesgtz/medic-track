// Package illnesslog is the log of temperature and symptoms during an illness (specs/082-bitacora-enfermedad): what a parent writes
// down, with its hour, for a child or for themself. The app records and draws; it never qualifies a value (no thresholds, no
// «fiebre», no colors of alert, no advice: Principio I). The note and the symptoms travel only in JSON bodies, never in an address,
// a message or error_logs.
package illnesslog

import (
	"time"

	"github.com/google/uuid"
)

// MaxPerSubject is how many entries a child (or a person) keeps at most: a guard against a runaway client, not a use limit.
const MaxPerSubject = 5000

// MaxNote is the longest note, in characters.
const MaxNote = 500

// DefaultPageSize and MaxPageSize are the page of the list.
const (
	DefaultPageSize = 50
	MaxPageSize     = 100
)

// The places where a temperature can be taken.
var measureSites = []string{"axillary", "oral", "rectal", "ear", "forehead"}

// Subject is whose log it is: a child (ChildID set) or a person (ChildID nil, AccountID the person's own account).
type Subject struct {
	ChildID   *uuid.UUID
	AccountID uuid.UUID
}

// ChildSubject is the log of a child.
func ChildSubject(childID uuid.UUID) Subject { return Subject{ChildID: &childID} }

// PersonSubject is the log of the person of an account.
func PersonSubject(accountID uuid.UUID) Subject { return Subject{AccountID: accountID} }

// IsChild is whether the log is a child's.
func (s Subject) IsChild() bool { return s.ChildID != nil }

// Actor is who writes or reads: the session's account and whether it can do everything on the subject (the owner, a Tutor of a
// paid family) or only mark (a Caregiver, a Tutor of a lapsed family): the latter corrects only what they wrote.
type Actor struct {
	AccountID uuid.UUID
	Full      bool
}

// Input is what a parent sends. RecordedAt is RFC 3339; Temperature in °C with one decimal.
type Input struct {
	RecordedAt       string
	UTCOffsetMinutes int
	Temperature      *float64
	MeasureSite      string
	SymptomCodes     []string
	Note             string
	ConsultationID   string
	ExpectedVersion  int
}

// Cleaned is an Input that passed validation: parsed, trimmed, the empty values as nil.
type Cleaned struct {
	RecordedAt        time.Time
	UTCOffsetMinutes  int
	TemperatureTenths *int
	MeasureSite       *string
	SymptomCodes      []string
	Note              *string
	ConsultationID    *uuid.UUID
}

// Symptom is a symptom of the catalog as it was marked.
type Symptom struct {
	Code string
	Name string
}

// ConsultationRef is the consultation an entry is linked to.
type ConsultationRef struct {
	ID         uuid.UUID
	DoctorName string
	Date       string // YYYY-MM-DD
}

// Entry is one annotation as it is read back.
type Entry struct {
	ID                uuid.UUID
	RecordedAt        time.Time
	UTCOffsetMinutes  int
	TemperatureTenths *int
	MeasureSite       *string
	Symptoms          []Symptom
	Note              *string
	Consultation      *ConsultationRef
	CreatedByID       *uuid.UUID
	CreatedByName     *string
	CreatedAt         time.Time
	CorrectedByName   *string
	CorrectedAt       *time.Time
	Version           int
	// CanEdit: the actor can correct and delete it (they can do everything, or they wrote it).
	CanEdit bool
}

// Temperature is the temperature in °C with one decimal, nil if none was written.
func (e Entry) Temperature() *float64 {
	if e.TemperatureTenths == nil {
		return nil
	}
	v := float64(*e.TemperatureTenths) / 10
	return &v
}

// ListQuery is a page of the list: Before is the cursor of the previous page, ConsultationID filters the linked ones.
type ListQuery struct {
	Before         string
	Limit          int
	ConsultationID *uuid.UUID
}

// Page is a page of the list, the most recent first.
type Page struct {
	Entries    []Entry
	NextCursor *string
	Total      int
}

// ChartPoint is one temperature of the chart.
type ChartPoint struct {
	ID                uuid.UUID
	RecordedAt        time.Time
	UTCOffsetMinutes  int
	TemperatureTenths int
	MeasureSite       *string
}

// Temperature is the point's temperature in °C with one decimal.
func (p ChartPoint) Temperature() float64 { return float64(p.TemperatureTenths) / 10 }

// ChartQuery is the period of the chart; a nil bound is open (both nil = every temperature the subject has).
type ChartQuery struct {
	From, To *time.Time
}

// Chart is what the chart draws: only the temperatures written down, nothing computed from them.
type Chart struct {
	Points      []ChartPoint
	First, Last *time.Time
}

// MaxChartSpan is the longest period of the chart when both bounds are given.
const MaxChartSpan = 400 * 24 * time.Hour
