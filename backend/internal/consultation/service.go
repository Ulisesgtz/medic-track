package consultation

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// startTimeFormat matches a 24-hour "HH:MM" string (e.g. "08:00", "23:59").
var startTimeFormat = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

// UTC offsets that exist in the world run from -12:00 to +14:00.
const (
	minUTCOffsetMinutes = -12 * 60
	maxUTCOffsetMinutes = 14 * 60
)

// maxPhotoBytes caps the decoded prescription photo size (research.md).
const maxPhotoBytes = 8 * 1024 * 1024 // 8 MiB

// CreateMedicationInput is a single medication entry within
// CreateConsultationInput.
type CreateMedicationInput struct {
	Name string
	// Kind is KindScheduled (empty means this, as before specs/095) or KindAsNeeded. An as-needed medication has an
	// Indication and no frequency, duration or start time (they are ignored if they arrive).
	Kind           string
	Indication     string
	FrequencyHours int
	DurationDays   int
	StartTime      *string // "HH:MM", required when creating (FR-010); the repository still stores nil for legacy data
}

// CreateConsultationInput is the input to Service.CreateConsultation,
// mirroring the POST /children/{childId}/consultations request body
// (contracts/post-consultations.md).
type CreateConsultationInput struct {
	DoctorName string
	// DoctorID is the directory doctor chosen (specs/099): kept only if it is a valid link when the consultation is written.
	DoctorID    *uuid.UUID
	ConsultDate time.Time
	Photo       []byte
	Notes       string
	// SymptomCodes are the catalog symptoms the parent marked (specs/012);
	// empty is valid. A repeated code is stored once (the repository).
	SymptomCodes []string
	Medications  []CreateMedicationInput
	// RecordOnly saves the consultation as a record (specs/024): the medications' start time is neither required nor kept,
	// so no doses are generated.
	RecordOnly bool
	// UTCOffsetMinutes is the parent's UTC offset (e.g. -360 for Mexico City
	// standard time). Each medication's StartTime is read in that offset so
	// the generated doses are real instants; 0 (the default) reads it as UTC.
	UTCOffsetMinutes int
}

// Service implements the Consultation/Medication/Dose business rules: field
// validation and dose-schedule generation (FR-004 through FR-016).
type Service struct {
	repo *Repository
}

// NewService creates a consultation Service backed by the given repository.
func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

// ListConsultations lists a child's consultations (FR-001).
func (s *Service) ListConsultations(ctx context.Context, childID uuid.UUID) ([]Consultation, error) {
	return s.repo.GetByChild(ctx, childID)
}

// SearchConsultations searches and filters a child's history (specs/031): the criteria are checked first — an invalid one
// never reaches the database — then the repository applies the plan (paid only) and the search.
func (s *Service) SearchConsultations(ctx context.Context, childID uuid.UUID, in HistorySearch) ([]Consultation, error) {
	search, errs := validateHistorySearch(in)
	if errs.HasErrors() {
		return nil, errs
	}
	return s.repo.Search(ctx, childID, search)
}

// SearchOwnConsultations is SearchConsultations over a person's own consultations (specs/058).
func (s *Service) SearchOwnConsultations(ctx context.Context, accountID uuid.UUID, in HistorySearch) ([]Consultation, error) {
	search, errs := validateHistorySearch(in)
	if errs.HasErrors() {
		return nil, errs
	}
	return s.repo.SearchOwn(ctx, accountID, search)
}

// OwnHistoryOptions is HistoryOptions over a person's own consultations (specs/058).
func (s *Service) OwnHistoryOptions(ctx context.Context, accountID uuid.UUID) (*HistoryOptions, error) {
	return s.repo.HistoryOptionsOwn(ctx, accountID)
}

// HistoryOptions lists the doctors and medications already registered for the child, for the history's choice lists.
func (s *Service) HistoryOptions(ctx context.Context, childID uuid.UUID) (*HistoryOptions, error) {
	return s.repo.HistoryOptions(ctx, childID)
}

// maxOverviewWindow caps the doses window: the overview is meant for "today"
// (a local day is at most 25h around DST), not for arbitrary ranges.
const maxOverviewWindow = 48 * time.Hour

// GetChildOverview returns the child's doses inside [from, to) and the
// treatment still running now. from/to must be a positive window of at most
// maxOverviewWindow.
func (s *Service) GetChildOverview(ctx context.Context, childID uuid.UUID, from, to time.Time) (*ChildOverview, error) {
	if errs := validateOverviewWindow(from, to); errs.HasErrors() {
		return nil, errs
	}
	return s.repo.GetOverview(ctx, childID, from, to, time.Now())
}

// GetOwnOverview is GetChildOverview for a person's own consultations (specs/058), with the same window rules.
func (s *Service) GetOwnOverview(ctx context.Context, accountID uuid.UUID, from, to time.Time) (*ChildOverview, error) {
	if errs := validateOverviewWindow(from, to); errs.HasErrors() {
		return nil, errs
	}
	return s.repo.GetOwnOverview(ctx, accountID, from, to, time.Now())
}

// ListOwnConsultations lists a person's own consultations (specs/058).
func (s *Service) ListOwnConsultations(ctx context.Context, accountID uuid.UUID) ([]Consultation, error) {
	return s.repo.ListOwn(ctx, accountID)
}

// validateOverviewWindow: `to` after `from`, and at most 48 hours apart.
func validateOverviewWindow(from, to time.Time) ValidationErrors {
	if !to.After(from) {
		return ValidationErrors{{Field: "to", Message: "must be after from"}}
	}
	if to.Sub(from) > maxOverviewWindow {
		return ValidationErrors{{Field: "to", Message: "the window cannot exceed 48 hours"}}
	}
	return nil
}

// CreateConsultation validates input and persists a new Consultation with
// its Medications and generated Doses (FR-004 through FR-010).
func (s *Service) CreateConsultation(ctx context.Context, childID uuid.UUID, input CreateConsultationInput) (*Consultation, error) {
	c, err := consultationFrom(input)
	if err != nil {
		return nil, err
	}
	if err := s.savePhoto(ctx, c, func() error { return s.repo.askBeforeUploadOfChild(ctx, childID, c) }); err != nil {
		return nil, err
	}
	if err := s.repo.Create(ctx, childID, c); err != nil {
		s.discardPhoto(ctx, c.PhotoRef)
		return nil, err
	}
	return c, nil
}

// CreateOwnConsultation registers a consultation of the person themself (specs/058): the same input and rules as a child's,
// and the paid plan of their own things (Repository.CreateOwn).
func (s *Service) CreateOwnConsultation(ctx context.Context, accountID uuid.UUID, input CreateConsultationInput) (*Consultation, error) {
	c, err := consultationFrom(input)
	if err != nil {
		return nil, err
	}
	if err := s.savePhoto(ctx, c, func() error { return s.repo.askBeforeUploadOfPerson(ctx, accountID) }); err != nil {
		return nil, err
	}
	if err := s.repo.CreateOwn(ctx, accountID, c); err != nil {
		s.discardPhoto(ctx, c.PhotoRef)
		return nil, err
	}
	return c, nil
}

// savePhoto uploads the photo to the bucket BEFORE the transaction that records it (specs/084): if the bucket does not answer
// nothing is saved (photos.ErrStorageUnavailable). Without the bucket configured the photo stays in the database as before.
// `room` is asked first, so a photo that would be refused is not uploaded.
func (s *Service) savePhoto(ctx context.Context, c *Consultation, room func() error) error {
	if !s.repo.photos.Enabled() || len(c.Photo) == 0 {
		return nil
	}
	if err := room(); err != nil {
		return err
	}
	ref, err := s.repo.photos.Save(ctx, c.Photo)
	if errors.Is(err, photos.ErrNotAnImage) {
		return ValidationErrors{{Field: "photoBase64", Message: "photo must be a JPEG, PNG, GIF, WebP or HEIC image"}}
	}
	if err != nil {
		return err
	}
	c.PhotoRef = &ref
	return nil
}

// discardPhoto queues the object of a photo whose consultation was not saved.
func (s *Service) discardPhoto(ctx context.Context, ref *photos.Ref) {
	if ref != nil {
		s.repo.photos.Discard(ctx, ref.Object)
	}
}

// consultationFrom validates a new consultation and builds it, with the start times dropped when it is only a record.
func consultationFrom(input CreateConsultationInput) (*Consultation, error) {
	if errs := validateCreateConsultationInput(input); errs.HasErrors() {
		return nil, errs
	}

	c := &Consultation{
		DoctorName:       input.DoctorName,
		DoctorID:         input.DoctorID,
		ConsultDate:      input.ConsultDate,
		Photo:            input.Photo,
		Notes:            input.Notes,
		SymptomCodes:     input.SymptomCodes,
		RecordOnly:       input.RecordOnly,
		ScheduleLocation: time.FixedZone("client", input.UTCOffsetMinutes*60),
	}
	for _, m := range input.Medications {
		startTime := m.StartTime
		if input.RecordOnly {
			// The server, not the client, guarantees "no schedule": without a start time no doses are generated.
			startTime = nil
		}
		c.Medications = append(c.Medications, newMedication(m, startTime))
	}
	return c, nil
}

// GetConsultation retrieves a consultation's full detail (FR-013).
func (s *Service) GetConsultation(ctx context.Context, id uuid.UUID) (*Consultation, error) {
	return s.repo.GetByID(ctx, id)
}

// EndTreatment ends a medication early, once (specs/016).
func (s *Service) EndTreatment(ctx context.Context, consultationID, medicationID uuid.UUID) (*Medication, error) {
	return s.repo.EndTreatment(ctx, consultationID, medicationID)
}

// MaxExtensionDoses is the most doses one extension may add: 20 days every 8 hours, so a typo can't add a year.
const MaxExtensionDoses = 60

// ExtendTreatment adds `doses` doses to the end of a medication, because the parent decided so (specs/020).
func (s *Service) ExtendTreatment(ctx context.Context, consultationID, medicationID uuid.UUID, doses int) (*Medication, error) {
	if doses < 1 || doses > MaxExtensionDoses {
		return nil, ValidationErrors{{Field: "doses", Message: "must be a whole number between 1 and 60"}}
	}
	return s.repo.ExtendTreatment(ctx, consultationID, medicationID, doses)
}

// MarkDose sets a dose's taken status, with no restriction based on its
// scheduled date or the treatment's duration (FR-011, FR-016). The update
// is scoped to consultationID — a doseID that exists but belongs to a
// different consultation is treated as not found (ErrDoseNotFound).
func (s *Service) MarkDose(ctx context.Context, consultationID, doseID uuid.UUID, taken bool, actor Actor) (*Dose, error) {
	return s.repo.UpdateDoseStatus(ctx, consultationID, doseID, taken, actor)
}

func validateCreateConsultationInput(input CreateConsultationInput) ValidationErrors {
	var errs ValidationErrors

	if input.DoctorName == "" {
		errs = append(errs, ValidationError{Field: "doctorName", Message: "doctor name is required"})
	}
	if input.ConsultDate.IsZero() {
		errs = append(errs, ValidationError{Field: "consultDate", Message: "consult date is required"})
	} else if input.ConsultDate.After(time.Now()) {
		errs = append(errs, ValidationError{Field: "consultDate", Message: "consult date cannot be in the future"})
	}
	// An empty photo is checked by the repository: it is only accepted once the account has reached MaxPhotosPerAccount.
	if len(input.Photo) > maxPhotoBytes {
		errs = append(errs, ValidationError{Field: "photoBase64", Message: "photo exceeds the 8MB size limit"})
	}
	if input.UTCOffsetMinutes < minUTCOffsetMinutes || input.UTCOffsetMinutes > maxUTCOffsetMinutes {
		errs = append(errs, ValidationError{Field: "utcOffsetMinutes", Message: "must be between -840 and 840"})
	}
	if len(input.Medications) == 0 {
		// FR-015: a consultation with no medications is invalid.
		errs = append(errs, ValidationError{Field: "medications", Message: "at least one medication is required"})
	}

	for i, m := range input.Medications {
		errs = append(errs, validateMedication(i, m, input.RecordOnly)...)
	}

	return errs
}

// kindOrDefault is the kind a medication of a request has: a request that doesn't say is a scheduled one (what every client
// before specs/095 sends).
func kindOrDefault(kind string) string {
	if kind == "" {
		return KindScheduled
	}
	return kind
}

// maxIndicationRunes is the longest indication of an as-needed medication (the database checks the same).
const maxIndicationRunes = 200

// validateMedication checks one medication of a new consultation by its kind. An as-needed one needs its indication and
// nothing of a schedule; a scheduled one needs frequency, duration and — unless the consultation is only a record — a
// start time, because without it no doses would be generated (specs/024, FR-010).
func validateMedication(i int, m CreateMedicationInput, recordOnly bool) ValidationErrors {
	prefix := "medications"
	var errs ValidationErrors
	if m.Name == "" {
		errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "name"), Message: "medication name is required"})
	}
	switch kindOrDefault(m.Kind) {
	case KindAsNeeded:
		return append(errs, validateIndication(fieldIndex(prefix, i, "indication"), m.Indication)...)
	case KindScheduled:
	default:
		return append(errs, ValidationError{Field: fieldIndex(prefix, i, "kind"), Message: "invalid"})
	}
	return append(errs, validateSchedule(i, m, recordOnly)...)
}

// validateSchedule checks the schedule of a scheduled medication: frequency, duration and, unless only a record, the start.
func validateSchedule(i int, m CreateMedicationInput, recordOnly bool) ValidationErrors {
	prefix := "medications"
	var errs ValidationErrors
	if m.FrequencyHours <= 0 {
		errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "frequencyHours"), Message: "must be a positive integer"})
	}
	if m.DurationDays <= 0 {
		errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "durationDays"), Message: "must be a positive integer"})
	}
	if recordOnly {
		return errs
	}
	if m.StartTime == nil || *m.StartTime == "" {
		errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "startTime"), Message: "start time is required"})
	} else if !startTimeFormat.MatchString(*m.StartTime) {
		errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "startTime"), Message: "must be a 24-hour HH:MM time"})
	}
	return errs
}

// validateIndication: 1 to 200 characters once trimmed. The message is a fixed code and never repeats what was written.
func validateIndication(field, indication string) ValidationErrors {
	switch n := utf8.RuneCountInString(strings.TrimSpace(indication)); {
	case n == 0:
		return ValidationErrors{{Field: field, Message: "required"}}
	case n > maxIndicationRunes:
		return ValidationErrors{{Field: field, Message: "too_long"}}
	}
	return nil
}

// newMedication builds the medication a valid input describes: an as-needed one keeps only its trimmed indication, never a
// schedule.
func newMedication(m CreateMedicationInput, startTime *string) Medication {
	if kindOrDefault(m.Kind) == KindAsNeeded {
		indication := strings.TrimSpace(m.Indication)
		return Medication{Name: m.Name, Kind: KindAsNeeded, Indication: &indication}
	}
	return Medication{Name: m.Name, Kind: KindScheduled, FrequencyHours: m.FrequencyHours, DurationDays: m.DurationDays, StartTime: startTime}
}

// uniqueCodes drops repeated symptom codes, keeping the first occurrence's
// order: a symptom is stored once per consultation (Repository.Create).
func uniqueCodes(codes []string) []string {
	seen := make(map[string]bool, len(codes))
	unique := make([]string, 0, len(codes))
	for _, code := range codes {
		if !seen[code] {
			seen[code] = true
			unique = append(unique, code)
		}
	}
	return unique
}

func fieldIndex(prefix string, i int, field string) string {
	return prefix + "[" + strconv.Itoa(i) + "]." + field
}

// RecordGiven registers one time an as-needed medication was given (specs/095), by the actor.
func (s *Service) RecordGiven(ctx context.Context, consultationID, medicationID uuid.UUID, in GivenInput, actor Actor) (*GivenDose, error) {
	return s.repo.RecordGiven(ctx, consultationID, medicationID, in, actor)
}

// UpdateGiven corrects the hour and the note of a registered dose; only its author or who can do everything.
func (s *Service) UpdateGiven(ctx context.Context, consultationID, medicationID, givenID uuid.UUID, in GivenInput, actor Actor) (*GivenDose, error) {
	return s.repo.UpdateGiven(ctx, consultationID, medicationID, givenID, in, actor)
}

// DeleteGiven deletes a registered dose; only its author or who can do everything.
func (s *Service) DeleteGiven(ctx context.Context, consultationID, medicationID, givenID uuid.UUID, actor Actor) error {
	return s.repo.DeleteGiven(ctx, consultationID, medicationID, givenID, actor)
}

// AsNeededForChild lists a child's «en caso de» medications in use (specs/095).
func (s *Service) AsNeededForChild(ctx context.Context, childID uuid.UUID) ([]AsNeededItem, error) {
	return s.repo.AsNeededForChild(ctx, childID)
}

// AsNeededForPerson lists a person's own «en caso de» medications in use (specs/095).
func (s *Service) AsNeededForPerson(ctx context.Context, accountID uuid.UUID) ([]AsNeededItem, error) {
	return s.repo.AsNeededForPerson(ctx, accountID)
}
