package cabinet

import (
	"encoding/base64"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
	"github.com/Ulisesgtz/medic-track/backend/internal/imagecheck"
)

const maxPhotoBytes = 5 << 20

// Validate trims the texts and checks every field of a medicine; only the name is required. The messages are fixed and never
// repeat what was written.
func Validate(in Input) (Input, ValidationErrors) {
	in = clean(in)
	var errs ValidationErrors
	for _, f := range []struct{ field, message string }{
		{"name", nameError(in.Name)},
		{"strength", lengthError(in.Strength, 60, "La concentración puede tener hasta 60 caracteres.")},
		{"quantity", quantityError(in.Quantity)},
		{"unit", unitError(in.Unit)},
		{"expires", expiresError(in.Expires)},
		{"note", lengthError(in.Note, 500, "La nota puede tener hasta 500 caracteres.")},
	} {
		if f.message != "" {
			errs = append(errs, httpx.FieldError{Field: f.field, Message: f.message})
		}
	}
	return in, errs
}

// clean trims the texts and turns an optional datum with nothing written (unit "", an expiry date of zeros) into nil.
func clean(in Input) Input {
	in.Name = strings.TrimSpace(in.Name)
	in.Strength = strings.TrimSpace(in.Strength)
	in.Note = strings.TrimSpace(in.Note)
	if in.Unit != nil && *in.Unit == "" {
		in.Unit = nil
	}
	if in.Expires != nil && *in.Expires == (Expires{}) {
		in.Expires = nil
	}
	return in
}

func nameError(name string) string {
	if name == "" {
		return "Escribe el nombre del medicamento."
	}
	return lengthError(name, 120, "El nombre puede tener hasta 120 caracteres.")
}

func lengthError(text string, max int, message string) string {
	if utf8.RuneCountInString(text) > max {
		return message
	}
	return ""
}

func quantityError(q *int) string {
	if q != nil && (*q < 0 || *q > 999) {
		return "La cantidad va de 0 a 999."
	}
	return ""
}

func unitError(u *string) string {
	if u != nil && !slices.Contains(Units, *u) {
		return "Elige la unidad."
	}
	return ""
}

// expiresError is what is wrong with an expiry date, "" when it is empty or complete and real.
func expiresError(e *Expires) string {
	switch {
	case e == nil:
		return ""
	case e.Year == 0 || e.Month == 0:
		return "Elige el mes y el año, o deja la fecha vacía."
	case !validExpires(*e):
		return "Elige el mes y el año de la caducidad."
	}
	return ""
}

func validExpires(e Expires) bool {
	if e.Year < 2000 || e.Year > 2100 || e.Month < 1 || e.Month > 12 {
		return false
	}
	if e.Day == nil {
		return true
	}
	d := *e.Day
	// A date that exists in its month: 31 feb comes back as another month.
	return d >= 1 && d <= 31 && time.Date(e.Year, time.Month(e.Month), d, 0, 0, 0, 0, time.UTC).Day() == d
}

// DecodePhoto turns the base64 a client sent into the image bytes: an image the app accepts and no bigger than 5 MiB.
func DecodePhoto(photoBase64 string) ([]byte, ValidationErrors) {
	bad := ValidationErrors{{Field: "photoBase64", Message: "La foto no es una imagen válida."}}
	raw, err := base64.StdEncoding.DecodeString(photoBase64)
	if err != nil || len(raw) == 0 {
		return nil, bad
	}
	if len(raw) > maxPhotoBytes {
		return nil, ValidationErrors{{Field: "photoBase64", Message: "La foto puede pesar hasta 5 MB."}}
	}
	if !imagecheck.LooksLike(raw) {
		return nil, bad
	}
	return raw, nil
}
