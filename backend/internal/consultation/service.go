package consultation

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"time"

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
	Name           string
	FrequencyHours int
	DurationDays   int
	StartTime      *string // "HH:MM", required when creating (FR-010); the repository still stores nil for legacy data
}

// CreateConsultationInput is the input to Service.CreateConsultation,
// mirroring the POST /children/{childId}/consultations request body
// (contracts/post-consultations.md).
type CreateConsultationInput struct {
	DoctorName  string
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
	if err := s.savePhoto(ctx, c); err != nil {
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
	if err := s.savePhoto(ctx, c); err != nil {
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
func (s *Service) savePhoto(ctx context.Context, c *Consultation) error {
	if !s.repo.photos.Enabled() || len(c.Photo) == 0 {
		return nil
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
		c.Medications = append(c.Medications, Medication{
			Name:           m.Name,
			FrequencyHours: m.FrequencyHours,
			DurationDays:   m.DurationDays,
			StartTime:      startTime,
		})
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
		prefix := "medications"
		if m.Name == "" {
			errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "name"), Message: "medication name is required"})
		}
		if m.FrequencyHours <= 0 {
			errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "frequencyHours"), Message: "must be a positive integer"})
		}
		if m.DurationDays <= 0 {
			errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "durationDays"), Message: "must be a positive integer"})
		}
		// A start time is required: without it no doses would be generated (and the child would show no
		// active treatment). Consultations saved before this rule keep a NULL start time (FR-010). A record-only
		// consultation (specs/024) has no schedule: its start time is not asked for.
		if input.RecordOnly {
			continue
		}
		if m.StartTime == nil || *m.StartTime == "" {
			errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "startTime"), Message: "start time is required"})
		} else if !startTimeFormat.MatchString(*m.StartTime) {
			errs = append(errs, ValidationError{Field: fieldIndex(prefix, i, "startTime"), Message: "must be a 24-hour HH:MM time"})
		}
	}

	return errs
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
