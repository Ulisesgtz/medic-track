// Package appointment is the «próxima cita» of a consultation (specs/033-recordatorios-suplementos-citas, part 2): the date the
// pediatrician gave to come back, the notices before it, and its state. An appointment is not medical record: it is created,
// edited and marked without touching the consultation, and it is never deleted (a canceled one stays in the history).
package appointment

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

// Status is where an appointment is. `scheduled`, `done` and `canceled` are stored; `unmarked` («Pasó sin marcar») is derived:
// a scheduled appointment whose local day already ended.
type Status string

const (
	StatusScheduled Status = "scheduled"
	StatusDone      Status = "done"
	StatusCanceled  Status = "canceled"
	StatusUnmarked  Status = "unmarked"
)

// NoticeKind is how a notice is placed: some time before the appointment, or at a fixed local hour some days before.
type NoticeKind string

const (
	KindBefore NoticeKind = "before"
	KindAtTime NoticeKind = "at_time"
)

const (
	// MaxNotices is the most notices one appointment can have.
	MaxNotices = 5
	// MaxLeadMinutes is the longest «tiempo antes» (30 days).
	MaxLeadMinutes = 43200
	// MaxDaysBefore is the most days before for a fixed hour.
	MaxDaysBefore = 30
	MaxNoteLength = 500
	// MaxDoctorLength, MaxLocationLength and MaxLocationURLLength bound the doctor and the place of an appointment.
	MaxDoctorLength      = 200
	MaxLocationLength    = 300
	MaxLocationURLLength = 500
)

// DefaultNotices are the notices a new appointment gets when the request doesn't say: one day before and two hours before.
func DefaultNotices() []NoticeInput {
	day, hours := 24*60, 2*60
	return []NoticeInput{{Kind: KindBefore, LeadMinutes: &day}, {Kind: KindBefore, LeadMinutes: &hours}}
}

// NoticeInput is a notice as the form sends it.
type NoticeInput struct {
	Kind        NoticeKind `json:"kind"`
	LeadMinutes *int       `json:"leadMinutes"`
	DaysBefore  *int       `json:"daysBefore"`
	AtTime      *string    `json:"atTime"`
}

// Input is an appointment as the form sends it (create and edit send the whole thing). `Notices` nil means «the defaults»; an
// empty list is respected.
type Input struct {
	StartsAt         time.Time      `json:"startsAt"`
	UtcOffsetMinutes int            `json:"utcOffsetMinutes"`
	Note             string         `json:"note"`
	Notices          *[]NoticeInput `json:"notices"`
	// Doctor is the appointment's own doctor; empty on an appointment of a consultation means «the consultation's».
	Doctor string `json:"doctor"`
	// DoctorID is a doctor of the family's directory (specs/099): absent keeps what is saved (when editing; a new one has
	// none), null removes the link, an id sets it — kept only if it is a valid link when saved, otherwise no link, no error.
	DoctorID OptionalID `json:"doctorId" swaggertype:"string"`
	// Location is the place as the parent wrote it; LocationURL an optional https link to it (a Google Maps link).
	Location    string `json:"location"`
	LocationURL string `json:"locationUrl"`
}

// OptionalID is a JSON value that tells «absent» from «null»: Set is true when the field came in the body, ID nil for null (or
// for something that is not a UUID, which can never be a valid link).
type OptionalID struct {
	Set bool
	ID  *uuid.UUID
}

// UnmarshalJSON marks the field as sent.
func (o *OptionalID) UnmarshalJSON(b []byte) error {
	o.Set, o.ID = true, nil
	var s *string
	if err := json.Unmarshal(b, &s); err != nil {
		return nil // not a string: no link
	}
	o.ID = doctors.ParseID(s)
	return nil
}

// Notice is a stored notice with the instant it fires.
type Notice struct {
	ID          uuid.UUID
	Kind        NoticeKind
	LeadMinutes int
	DaysBefore  int
	AtTime      string // "HH:MM"
	FireAt      time.Time
	CreatedAt   time.Time
}

// Appointment is a stored appointment with its consultation's doctor and date, for showing.
type Appointment struct {
	ID               uuid.UUID
	// ConsultationID is uuid.Nil for an appointment added without a consultation (specs/043).
	ConsultationID   uuid.UUID
	ChildID          uuid.UUID
	AccountID        uuid.UUID
	DoctorName       string
	ConsultDate      string // "YYYY-MM-DD"
	// DoctorID is the directory doctor while its link is valid (specs/099); Doctor is what the answers show of it.
	DoctorID *uuid.UUID
	Doctor   *doctors.Ref
	StartsAt         time.Time
	UtcOffsetMinutes int
	Note             string
	Location         string
	LocationURL      string
	Status           Status // the stored status
	// Derived is the status the parent sees: Status, or «unmarked» when a scheduled one's day already ended; filled by the service.
	Derived   Status
	StatusBy  string // first name of who changed the status
	StatusAt  *time.Time
	CreatedBy string
	Notices   []Notice
	// PaidPlan is the owner account's plan (the plan is the server's).
	PaidPlan bool
	// MyReminders: the session has not turned this appointment's reminders off; filled by the service.
	MyReminders bool
}
