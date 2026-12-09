package doctorlink

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/childrecord"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/growth"
	"github.com/Ulisesgtz/medic-track/backend/internal/vaccination"
)

// View is what the doctor sees (contracts/api.md, «Vista del médico»). It has its own shape on purpose, so nothing the family's
// screens carry can leak by adding a field somewhere else: no photos, no doses or who marked them, no internal ids, no account,
// no plan and not the note of the link. A section that was not chosen is a nil pointer: its key does not exist in the JSON
// (D8). A chosen one without data is a pointer to an empty list: `[]`, never null.
type View struct {
	Child         ViewChild           `json:"child"`
	ViewedAt      time.Time           `json:"viewedAt"`
	ExpiresAt     time.Time           `json:"expiresAt"`
	Sections      []Section           `json:"sections"`
	Consultations *[]ViewConsultation `json:"consultations,omitempty"`
	Record        *ViewRecord         `json:"record,omitempty"`
	Vaccinations  *[]ViewVaccination  `json:"vaccinations,omitempty"`
	Growth        *[]ViewMeasurement  `json:"growth,omitempty"`
}

// ViewChild is who the record is of.
type ViewChild struct {
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
	BirthDate string `json:"birthDate"`
}

// ViewConsultation is a visit as it was written; the doses taken are left out on purpose (FR-012).
type ViewConsultation struct {
	Date        string           `json:"date"`
	DoctorName  string           `json:"doctorName"`
	Symptoms    []string         `json:"symptoms"`
	Notes       string           `json:"notes"`
	RecordOnly  bool             `json:"recordOnly"`
	Medications []ViewMedication `json:"medications"`
}

// ViewMedication is what the doctor prescribed, with the fields of the indication that already exist.
type ViewMedication struct {
	Name           string  `json:"name"`
	Kind           string  `json:"kind"`
	Indication     *string `json:"indication"`
	FrequencyHours int     `json:"frequencyHours"`
	DurationDays   int     `json:"durationDays"`
	StartTime      *string `json:"startTime"`
	EndedOn        *string `json:"endedOn"`
}

// ViewRecord is the child's permanent sheet (FR-013).
type ViewRecord struct {
	BloodType    *string           `json:"bloodType"`
	Allergies    []ViewAllergy     `json:"allergies"`
	Conditions   []ViewCondition   `json:"conditions"`
	Pediatrician *ViewPediatrician `json:"pediatrician,omitempty"`
}

type ViewAllergy struct {
	Name string  `json:"name"`
	Kind *string `json:"kind"`
	Note *string `json:"note"`
}

type ViewCondition struct {
	Name string  `json:"name"`
	Note *string `json:"note"`
}

type ViewPediatrician struct {
	Name   *string `json:"name"`
	Phone  *string `json:"phone"`
	Office *string `json:"office"`
}

// ViewVaccination is a line of the vaccination card, without its photos (FR-014).
type ViewVaccination struct {
	Name       string  `json:"name"`
	DoseNumber *int    `json:"doseNumber"`
	AppliedOn  string  `json:"appliedOn"`
	Lot        *string `json:"lot"`
	Place      *string `json:"place"`
	Notes      *string `json:"notes"`
}

// ViewMeasurement is a weight and height taken on a day, as a list (no chart, no reading of it).
type ViewMeasurement struct {
	MeasuredOn string   `json:"measuredOn"`
	WeightKg   *float64 `json:"weightKg"`
	HeightCm   *float64 `json:"heightCm"`
	Note       *string  `json:"note"`
}

// Viewer reads the record of a child for the doctor, with the readers the family's own screens use.
type Viewer struct {
	pool          *pgxpool.Pool
	consultations *consultation.Repository
	records       *childrecord.Repository
	vaccinations  *vaccination.Repository
	growth        *growth.Repository
}

// NewViewer creates a Viewer.
func NewViewer(pool *pgxpool.Pool, c *consultation.Repository, r *childrecord.Repository, v *vaccination.Repository, g *growth.Repository) *Viewer {
	return &Viewer{pool: pool, consultations: c, records: r, vaccinations: v, growth: g}
}

const day = "2006-01-02"

// BuildView reads, at the time of asking, only the sections the link shows. A child that doesn't exist is ErrUnavailable.
func (v *Viewer) BuildView(ctx context.Context, childID uuid.UUID, sections []Section, expiresAt, now time.Time) (*View, error) {
	view := &View{ViewedAt: now, ExpiresAt: expiresAt, Sections: sections}
	var birth time.Time
	err := v.pool.QueryRow(ctx, `SELECT first_name, last_name, birth_date FROM children WHERE id = $1`, childID).
		Scan(&view.Child.FirstName, &view.Child.LastName, &birth)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUnavailable
	}
	if err != nil {
		return nil, fmt.Errorf("reading the child: %w", err)
	}
	view.Child.BirthDate = birth.Format(day)

	readers := map[Section]func() error{
		SectionConsultations: func() (err error) { view.Consultations, err = v.consultationsOf(ctx, childID); return },
		SectionRecord:        func() (err error) { view.Record, err = v.recordOf(ctx, childID); return },
		SectionVaccinations:  func() (err error) { view.Vaccinations, err = v.vaccinationsOf(ctx, childID); return },
		SectionGrowth:        func() (err error) { view.Growth, err = v.growthOf(ctx, childID); return },
	}
	for _, s := range sections {
		if err := readers[s](); err != nil {
			return nil, err
		}
	}
	return view, nil
}

func (v *Viewer) consultationsOf(ctx context.Context, childID uuid.UUID) (*[]ViewConsultation, error) {
	found, err := v.consultations.SearchAfterPlan(ctx, childID, consultation.HistorySearch{})
	if err != nil {
		return nil, fmt.Errorf("reading the consultations: %w", err)
	}
	ids := make([]uuid.UUID, len(found))
	for i, c := range found {
		ids[i] = c.ID
	}
	full, err := v.consultations.ListWithoutPhoto(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("reading the consultations' detail: %w", err)
	}
	out := make([]ViewConsultation, 0, len(full))
	for _, c := range full {
		out = append(out, viewConsultation(c))
	}
	return &out, nil
}

func viewConsultation(c *consultation.Consultation) ViewConsultation {
	out := ViewConsultation{
		Date: c.ConsultDate.Format(day), DoctorName: c.DoctorName, Notes: c.Notes, RecordOnly: c.RecordOnly,
		Symptoms: []string{}, Medications: []ViewMedication{},
	}
	for _, s := range c.Symptoms {
		out.Symptoms = append(out.Symptoms, s.Name)
	}
	for _, m := range c.Medications {
		med := ViewMedication{
			Name: m.Name, Kind: m.Kind, Indication: m.Indication, FrequencyHours: m.FrequencyHours, DurationDays: m.DurationDays, StartTime: m.StartTime,
		}
		if m.EndedAt != nil {
			ended := m.EndedAt.Format(day)
			med.EndedOn = &ended
		}
		out.Medications = append(out.Medications, med)
	}
	return out
}

func (v *Viewer) recordOf(ctx context.Context, childID uuid.UUID) (*ViewRecord, error) {
	rec, err := v.records.Get(ctx, childID)
	if err != nil {
		return nil, fmt.Errorf("reading the record: %w", err)
	}
	out := &ViewRecord{BloodType: rec.BloodType, Allergies: []ViewAllergy{}, Conditions: []ViewCondition{}}
	for _, a := range rec.Allergies {
		out.Allergies = append(out.Allergies, ViewAllergy{Name: a.Name, Kind: a.Kind, Note: a.Note})
	}
	for _, c := range rec.Conditions {
		out.Conditions = append(out.Conditions, ViewCondition{Name: c.Name, Note: c.Note})
	}
	if p := rec.Pediatrician; p != nil {
		out.Pediatrician = &ViewPediatrician{Name: p.Name, Phone: p.Phone, Office: p.Office}
	}
	return out, nil
}

func (v *Viewer) vaccinationsOf(ctx context.Context, childID uuid.UUID) (*[]ViewVaccination, error) {
	list, err := v.vaccinations.List(ctx, childID)
	if err != nil {
		return nil, fmt.Errorf("reading the vaccination card: %w", err)
	}
	out := make([]ViewVaccination, 0, len(list))
	for _, x := range list {
		out = append(out, ViewVaccination{Name: x.Name, DoseNumber: x.DoseNumber, AppliedOn: x.AppliedOn, Lot: x.Lot, Place: x.Place, Notes: x.Notes})
	}
	return &out, nil
}

func (v *Viewer) growthOf(ctx context.Context, childID uuid.UUID) (*[]ViewMeasurement, error) {
	list, err := v.growth.List(ctx, childID)
	if err != nil {
		return nil, fmt.Errorf("reading the growth record: %w", err)
	}
	out := make([]ViewMeasurement, 0, len(list))
	for _, m := range list {
		out = append(out, ViewMeasurement{MeasuredOn: m.MeasuredOn, WeightKg: m.WeightKg, HeightCm: m.HeightCm, Note: m.Note})
	}
	return &out, nil
}
