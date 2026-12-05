// Package doctors is the family's directory of doctors (specs/099-directorio-doctores): the doctors a family goes to, with the
// phones, the place and the note the family wrote, shared like the children. It belongs to the family's owner account (like
// the medicine cabinet); who may see or change it is the family rule of access.OnAccount. The app only keeps what the family
// typed: it never rates, recommends or orders doctors by use (Principio I).
package doctors

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

const (
	// MaxDoctors is how many doctors a family keeps (a storage safeguard, not a feature of a plan).
	MaxDoctors = 200
	// MaxPhones is how many phones a doctor has.
	MaxPhones = 2
)

var (
	// ErrDoctorNotFound: no doctor with that id in this family's directory.
	ErrDoctorNotFound = errors.New("doctor not found")
	// ErrLimit: the family already keeps MaxDoctors doctors.
	ErrLimit = errors.New("doctor limit reached")
)

// ValidationErrors are the fields of an invalid doctor, each with a fixed code (never the value written).
type ValidationErrors []httpx.FieldError

func (v ValidationErrors) Error() string {
	fields := make([]string, 0, len(v))
	for _, e := range v {
		fields = append(fields, e.Field)
	}
	return "invalid fields: " + strings.Join(fields, ", ")
}

// Phone is a number as the family wrote it, with an optional label («Consultorio», «Urgencias»).
type Phone struct {
	Number string
	Label  string
}

// Input is a doctor as the form sends it. Every text may be empty except the name.
type Input struct {
	Name      string
	Specialty string
	Phones    []Phone
	Place     string
	Address   string
	MapsURL   string
	Note      string
}

// Doctor is a saved doctor.
type Doctor struct {
	ID        uuid.UUID
	Name      string
	Specialty string
	Phones    []Phone
	Place     string
	Address   string
	MapsURL   string
	Note      string
	CreatedBy string
	CreatedAt time.Time
	UpdatedBy string
	UpdatedAt *time.Time
}

// Ref is what a consultation or an appointment shows of its doctor: where to open it and the first phone for «Llamar».
type Ref struct {
	ID        uuid.UUID
	Specialty string
	Phone     string
}

// Linked is how many consultations and appointments a new doctor was linked to.
type Linked struct {
	Consultations int
	Appointments  int
}
