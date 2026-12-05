// Package consultation implements the Consultation/Medication/Dose domain:
// registering a medical visit with its prescribed medications and marking
// each expected dose as taken.
package consultation

import (
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/catalog"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// Consultation represents a single medical visit for a child. It is never deleted; since specs/051 it can be edited
// (Repository.Update), but what was already registered — a marked dose, a dose whose time passed — never changes.
type Consultation struct {
	ID uuid.UUID
	// ChildID is the child the consultation is of; uuid.Nil for a person's own consultation (specs/058).
	ChildID uuid.UUID
	// AccountID is the account it belongs to: the child's, or the person whose own consultation it is (specs/058).
	AccountID  uuid.UUID
	DoctorName string
	// DoctorID is the directory doctor asked for when creating; when read it is the valid link (specs/099). Doctor is what the
	// responses show of it. The name written (DoctorName) is always kept.
	DoctorID    *uuid.UUID
	Doctor      *doctors.Ref
	ConsultDate time.Time
	Photo       []byte
	// PhotoRef is where the photo lives when it is in the bucket (specs/084): set when creating (Photo keeps the bytes for the
	// answer) and when reading a consultation whose photo was moved.
	PhotoRef *photos.Ref
	// PhotoUnavailable: the photo is in the bucket and it could not be fetched; the detail goes out without it.
	PhotoUnavailable bool
	// Notes is the parent's free text before the visit ("notas previas a la
	// consulta"); consultations saved before specs/012 keep their old
	// symptoms text here.
	Notes       string
	CreatedAt   time.Time
	Medications []Medication
	// SymptomCodes are the catalog symptoms the parent marked, only when
	// creating; a repeated code is stored once.
	SymptomCodes []string
	// Symptoms are the marked symptoms in catalog order, retired ones
	// included — filled by Create and GetByID.
	Symptoms []Symptom
	// SymptomNames are the same names, filled only when listing (GetByChild).
	SymptomNames []string
	// ScheduleLocation is the time zone in which each medication's StartTime
	// ("08:00") is read when generating doses — the parent's, so the dose
	// instants are real. Nil means ConsultDate's own location (UTC).
	ScheduleLocation *time.Location
	// RecordOnly says the consultation was saved only as a record (specs/024): its medications have no start time and no
	// doses exist. Set when creating, never changed (an edit keeps the kind, specs/051).
	RecordOnly bool
	// EditedAt and EditedBy are the last edit (specs/051): when, and the first name of the account that made it (never its
	// e-mail); nil if the consultation was never edited. Filled by GetByID.
	EditedAt *time.Time
	EditedBy *string
	// MedicationCount is filled only when listing (GetByChild), where the
	// medications themselves aren't loaded.
	MedicationCount int
}

// hasPhotoInput says the consultation being saved brings a photo, in bytes or already in the bucket.
func (c *Consultation) hasPhotoInput() bool { return len(c.Photo) > 0 || c.PhotoRef != nil }

// IsOwn says the consultation is a person's own, not a child's (specs/058).
func (c *Consultation) IsOwn() bool { return c.ChildID == uuid.Nil }

// Symptom is one catalog symptom marked on a consultation: something the
// parent observed, never a diagnosis (specs/012, Principio I). The catalog's
// own type, so both describe a symptom the same way.
type Symptom = catalog.Symptom

// Medication represents one medication prescribed within a Consultation.
type Medication struct {
	ID             uuid.UUID
	ConsultationID uuid.UUID
	Name           string
	// Kind is KindScheduled (with a schedule: frequency, duration, doses) or KindAsNeeded (specs/095: «en caso de», only an
	// Indication and the times the family gave it). It is fixed when the medication is saved.
	Kind string
	// Indication is what the doctor said, as the parent wrote it; only an as-needed medication has one.
	Indication *string
	// FrequencyHours and DurationDays are 0 for an as-needed medication (the database keeps them NULL).
	FrequencyHours int
	DurationDays   int
	StartTime      *string // "HH:MM", nil when no start time was given (FR-010)
	// EndedAt is when the parent ended the treatment early (specs/016); nil while it runs.
	EndedAt   *time.Time
	CreatedAt time.Time
	Doses     []Dose
	// ExtendableDoses is how many unregistered doses haven't been covered by an extension yet (specs/020): what the
	// app proposes adding. 0 when the treatment was ended. Derived when read, with the server's clock.
	ExtendableDoses int
	// Extensions are the parent's decisions to add doses to the end, oldest first.
	Extensions []Extension
	// AsNeeded is the registry of the times an as-needed medication was given; nil for a scheduled one.
	AsNeeded *AsNeededInfo
}

// The two kinds of a medication (specs/095).
const (
	KindScheduled = "scheduled"
	KindAsNeeded  = "as_needed"
)

// MaxGivenPerMedication is how many given doses an as-needed medication keeps: a ceiling against abuse, not a use limit.
const MaxGivenPerMedication = 500

// AsNeededInfo is what the family registered about an as-needed medication: when it was given, never when it can be again
// (Principio I).
type AsNeededInfo struct {
	Count int
	// Last is the most recent one; nil while none was registered.
	Last *GivenDose
	// Doses are all of them, the most recent first.
	Doses []GivenDose
}

// GivenDose is one time an as-needed medication was given, as the family registered it.
type GivenDose struct {
	ID      uuid.UUID
	GivenAt time.Time
	Note    *string
	// RecordedBy is the account that registered it; nil once that account was purged.
	RecordedBy     *uuid.UUID
	RecordedByName *string
	UpdatedAt      *time.Time
}

// Extension is one time the parent decided to add doses to the end of a medication (specs/020). Append-only.
type Extension struct {
	ID            uuid.UUID
	CreatedAt     time.Time
	ProposedDoses int
	AddedDoses    int
}

// Manual says the parent changed the number the app proposed.
func (e Extension) Manual() bool { return e.AddedDoses != e.ProposedDoses }

// TakenBy says who marked a dose and when (specs/032-compartir-con-familia): the first name of the person's account, never
// their e-mail. A dose marked before that feature has none ("tomada", without "por …").
type TakenBy struct {
	AccountID uuid.UUID
	Name      string
	At        time.Time
}

// Actor is who changes a dose mark: the session's own account and whether it can do everything (the owner or a Tutor) or
// only see and mark.
type Actor struct {
	AccountID uuid.UUID
	// DeviceID is the child's phone (specs/047) when the actor is one and not an account; never both.
	DeviceID uuid.UUID
	Full     bool
}

// Dose represents one expected occurrence of a Medication, generated only
// when the Medication has a StartTime (FR-009/FR-010). Taken is the only
// mutable field in the whole domain (FR-016).
type Dose struct {
	ID           uuid.UUID
	MedicationID uuid.UUID
	ScheduledAt  time.Time
	Taken        bool
	CreatedAt    time.Time
	// Status is derived when read (specs/013): pending, due, taken or unregistered.
	Status DoseStatus
	// Covered: an extension already took this unregistered dose into account (specs/020); it is not proposed again.
	Covered bool
	// TakenBy: who marked it and when; nil if it isn't marked or was marked before specs/032.
	TakenBy *TakenBy
}

// DoseOverview is one dose of any of a child's consultations, joined with its
// medication's name — what the child's "tomas de hoy" list shows.
type DoseOverview struct {
	ID uuid.UUID
	// Kind is "medication" (a consultation's dose) or "supplement" (a routine's, specs/033); a supplement's has RoutineID
	// and no ConsultationID, and its routine's name is in MedicationName.
	Kind           string
	RoutineID      uuid.UUID
	ConsultationID uuid.UUID
	MedicationName string
	ScheduledAt    time.Time
	Taken          bool
	// Status is derived when read (specs/013).
	Status DoseStatus
	// TakenBy as in Dose (specs/032).
	TakenBy *TakenBy
}

// ActiveTreatment is the medication whose last scheduled dose is furthest in
// the future. It is derived only from the dose schedule (no clinical
// judgement, Principio I): OtherCount is how many more medications still
// have doses ahead.
type ActiveTreatment struct {
	MedicationName string
	EndsAt         time.Time
	OtherCount     int
}

// ChildOverview backs the child detail summary: the doses inside a time
// window (the parent's "today") and the treatment still running, if any.
type ChildOverview struct {
	Doses           []DoseOverview
	ActiveTreatment *ActiveTreatment
}
