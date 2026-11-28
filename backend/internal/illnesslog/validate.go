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
	// check records the code of a field that failed; it says whether the field was fine.
	check := func(field, code string) bool {
		if code != "" {
			errs = append(errs, httpx.FieldError{Field: field, Message: code})
		}
		return code == ""
	}

	at, code := parseRecordedAt(in.RecordedAt, now)
	if check("recordedAt", code) {
		c.RecordedAt = at
	}
	if check("utcOffsetMinutes", validateOffset(in.UTCOffsetMinutes)) {
		c.UTCOffsetMinutes = in.UTCOffsetMinutes
	}
	c.TemperatureTenths = toTenths(in.Temperature, check)
	c.MeasureSite = cleanSite(in.MeasureSite, in.Temperature != nil, check)
	c.Note = cleanNote(in.Note, check)
	c.SymptomCodes = cleanSymptoms(in.SymptomCodes, check)
	c.ConsultationID = cleanConsultationID(in.ConsultationID, check)

	// At least one of the three. A bad temperature already said what is wrong: don't also say «nothing written».
	if in.Temperature == nil && c.Note == nil && len(c.SymptomCodes) == 0 && !hasField(errs, "note") && !hasField(errs, "symptomCodes") {
		check("entry", CodeEmpty)
	}
	return c, errs
}

type checkFn func(field, code string) bool

func parseRecordedAt(raw string, now time.Time) (time.Time, string) {
	at, err := time.Parse(time.RFC3339, strings.TrimSpace(raw))
	switch {
	case err != nil:
		return time.Time{}, CodeInvalid
	case at.After(now.Add(clockSlack)):
		return time.Time{}, CodeFuture
	}
	return at.UTC(), ""
}

func validateOffset(minutes int) string {
	if minutes < -840 || minutes > 840 {
		return CodeInvalid
	}
	return ""
}

func toTenths(temp *float64, check checkFn) *int {
	if temp == nil {
		return nil
	}
	v := *temp
	tenths := math.Round(v * 10)
	if math.IsNaN(v) || math.IsInf(v, 0) || math.Abs(v*10-tenths) > 1e-6 || tenths < minTenths || tenths > maxTenths {
		check("temperature", CodeOutOfRange)
		return nil
	}
	t := int(tenths)
	return &t
}

// cleanSite: a place only makes sense with a temperature, and only one of the known places.
func cleanSite(raw string, hasTemperature bool, check checkFn) *string {
	site := strings.TrimSpace(raw)
	if site == "" {
		return nil
	}
	if !check("measureSite", siteCode(site, hasTemperature)) {
		return nil
	}
	return &site
}

func siteCode(site string, hasTemperature bool) string {
	if !validSite(site) || !hasTemperature {
		return CodeInvalid
	}
	return ""
}

func cleanNote(raw string, check checkFn) *string {
	note := strings.TrimSpace(raw)
	if note == "" {
		return nil
	}
	if utf8.RuneCountInString(note) > MaxNote {
		check("note", CodeTooLong)
		return nil
	}
	return &note
}

// cleanSymptoms trims, drops repeats and refuses a blank code or more than maxCodes.
func cleanSymptoms(raw []string, check checkFn) []string {
	var out []string
	seen := map[string]bool{}
	for _, code := range raw {
		code = strings.TrimSpace(code)
		if code == "" {
			check("symptomCodes", CodeInvalid)
			break
		}
		if !seen[code] {
			seen[code] = true
			out = append(out, code)
		}
	}
	if len(out) > maxCodes {
		check("symptomCodes", CodeInvalid)
	}
	return out
}

func cleanConsultationID(raw string, check checkFn) *uuid.UUID {
	id := strings.TrimSpace(raw)
	if id == "" {
		return nil
	}
	parsed, err := uuid.Parse(id)
	if err != nil {
		check("consultationId", CodeInvalid)
		return nil
	}
	return &parsed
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
