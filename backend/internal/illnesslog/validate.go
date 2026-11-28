package illnesslog

import (
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// The limits of data-model.md, the same as the CHECKs of migration 0042: a check of the capture («385»), never a medical
// threshold, and never shown as a reference.
const (
	minTenths = 300
	maxTenths = 450
	// clockSlack is how far ahead of the server's clock an entry may be dated (a phone's clock a little fast).
	clockSlack = 5 * time.Minute
	maxCodes   = 30
)

// Validate cleans an Input and checks it. `now` is the server's clock. The date against the birth is checked by the repository
// with the child's row locked. Every error is a fixed code (the Code… constants) that never repeats what was written.
func Validate(in Input, now time.Time) (Cleaned, ValidationErrors) {
	var errs ValidationErrors
	var c Cleaned
	add := func(field, code string) { errs = append(errs, httpx.FieldError{Field: field, Message: code}) }

	if at, err := time.Parse(time.RFC3339, strings.TrimSpace(in.RecordedAt)); err != nil {
		add("recordedAt", CodeInvalid)
	} else if at.After(now.Add(clockSlack)) {
		add("recordedAt", CodeFuture)
	} else {
		c.RecordedAt = at.UTC()
	}
	if in.UTCOffsetMinutes < -840 || in.UTCOffsetMinutes > 840 {
		add("utcOffsetMinutes", CodeInvalid)
	} else {
		c.UTCOffsetMinutes = in.UTCOffsetMinutes
	}

	if in.Temperature != nil {
		v := *in.Temperature
		tenths := math.Round(v * 10)
		if math.IsNaN(v) || math.IsInf(v, 0) || math.Abs(v*10-tenths) > 1e-6 || tenths < minTenths || tenths > maxTenths {
			add("temperature", CodeOutOfRange)
		} else {
			t := int(tenths)
			c.TemperatureTenths = &t
		}
	}

	if site := strings.TrimSpace(in.MeasureSite); site != "" {
		switch {
		case !validSite(site):
			add("measureSite", CodeInvalid)
		case in.Temperature == nil:
			add("measureSite", CodeInvalid)
		default:
			c.MeasureSite = &site
		}
	}

	note := strings.TrimSpace(in.Note)
	switch {
	case note == "":
	case utf8.RuneCountInString(note) > MaxNote:
		add("note", CodeTooLong)
	default:
		c.Note = &note
	}

	seen := map[string]bool{}
	for _, code := range in.SymptomCodes {
		code = strings.TrimSpace(code)
		if code == "" {
			add("symptomCodes", CodeInvalid)
			break
		}
		if !seen[code] {
			seen[code] = true
			c.SymptomCodes = append(c.SymptomCodes, code)
		}
	}
	if len(c.SymptomCodes) > maxCodes {
		add("symptomCodes", CodeInvalid)
	}

	if id := strings.TrimSpace(in.ConsultationID); id != "" {
		if parsed, err := uuid.Parse(id); err != nil {
			add("consultationId", CodeInvalid)
		} else {
			c.ConsultationID = &parsed
		}
	}

	// At least one of the three. A bad temperature already said what is wrong: don't also say «nothing written».
	if in.Temperature == nil && c.Note == nil && len(c.SymptomCodes) == 0 && !hasField(errs, "note") && !hasField(errs, "symptomCodes") {
		add("entry", CodeEmpty)
	}
	return c, errs
}

func hasField(errs ValidationErrors, field string) bool {
	for _, e := range errs {
		if e.Field == field {
			return true
		}
	}
	return false
}

func validSite(s string) bool {
	for _, v := range measureSites {
		if v == s {
			return true
		}
	}
	return false
}
