package doctors

import (
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpsurl"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// The fixed codes of a field error. They never repeat what was written.
const (
	codeRequired = "required"
	codeTooLong  = "too_long"
	codeInvalid  = "invalid"
)

const (
	maxName      = 200
	maxSpecialty = 80
	maxLabel     = 30
	maxNumber    = 30
	maxPlace     = 200
	maxAddress   = 300
	maxMapsURL   = 500
	maxNote      = 500
	minDigits    = 7
	maxDigits    = 15
)

// Validate trims the texts and checks every field of a doctor. An empty text other than the name is allowed (it is saved as
// nothing). The errors name the field and carry a fixed code, never the value.
func Validate(in Input) (Input, ValidationErrors) {
	var errs ValidationErrors
	in.Name = strings.TrimSpace(in.Name)
	switch {
	case in.Name == "":
		errs = append(errs, httpx.FieldError{Field: "name", Message: codeRequired})
	case tooLong(in.Name, maxName):
		errs = append(errs, httpx.FieldError{Field: "name", Message: codeTooLong})
	}
	in.Specialty = checkText(&errs, "specialty", in.Specialty, maxSpecialty)
	in.Place = checkText(&errs, "place", in.Place, maxPlace)
	in.Address = checkText(&errs, "address", in.Address, maxAddress)
	in.Note = checkText(&errs, "note", in.Note, maxNote)
	in.MapsURL = checkURL(&errs, in.MapsURL)
	in.Phones = checkPhones(&errs, in.Phones)
	return in, errs
}

func tooLong(s string, max int) bool { return utf8.RuneCountInString(s) > max }

func checkText(errs *ValidationErrors, field, raw string, max int) string {
	s := strings.TrimSpace(raw)
	if tooLong(s, max) {
		*errs = append(*errs, httpx.FieldError{Field: field, Message: codeTooLong})
	}
	return s
}

func checkURL(errs *ValidationErrors, raw string) string {
	s := strings.TrimSpace(raw)
	switch {
	case s == "":
	case tooLong(s, maxMapsURL):
		*errs = append(*errs, httpx.FieldError{Field: "mapsUrl", Message: codeTooLong})
	case !httpsurl.Valid(s):
		*errs = append(*errs, httpx.FieldError{Field: "mapsUrl", Message: codeInvalid})
	}
	return s
}

// checkPhones drops the empty rows, keeps the order and checks each number and label. More than MaxPhones is one error on
// `phones`.
func checkPhones(errs *ValidationErrors, raw []Phone) []Phone {
	kept := make([]Phone, 0, len(raw))
	for _, p := range raw {
		p.Number, p.Label = strings.TrimSpace(p.Number), strings.TrimSpace(p.Label)
		if p.Number != "" || p.Label != "" {
			kept = append(kept, p)
		}
	}
	if len(kept) > MaxPhones {
		*errs = append(*errs, httpx.FieldError{Field: "phones", Message: codeTooLong})
		return kept[:MaxPhones]
	}
	for i, p := range kept {
		if code := phoneCode(p.Number); code != "" {
			*errs = append(*errs, httpx.FieldError{Field: phoneField(i, "number"), Message: code})
		}
		if tooLong(p.Label, maxLabel) {
			*errs = append(*errs, httpx.FieldError{Field: phoneField(i, "label"), Message: codeTooLong})
		}
	}
	return kept
}

func phoneField(i int, part string) string {
	return "phones[" + strconv.Itoa(i) + "]." + part
}

// phoneCode checks a number: digits, spaces and `- ( ) .`, a `+` only at the start, 7 to 15 digits. "" when it is fine.
func phoneCode(number string) string {
	if number == "" {
		return codeRequired
	}
	if tooLong(number, maxNumber) {
		return codeTooLong
	}
	if digits, ok := phoneDigits(number); !ok || digits < minDigits || digits > maxDigits {
		return codeInvalid
	}
	return ""
}

// phoneDigits counts the digits of a number and says whether it only has what a phone may: digits, spaces, `- ( ) .` and a
// `+` at the start.
func phoneDigits(number string) (int, bool) {
	digits := 0
	for i, r := range number {
		switch {
		case r >= '0' && r <= '9':
			digits++
		case r == '+' && i == 0:
		case strings.ContainsRune(" -().", r):
		default:
			return 0, false
		}
	}
	return digits, true
}
