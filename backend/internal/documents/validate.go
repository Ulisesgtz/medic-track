package documents

import (
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	_ "time/tzdata" // the zone database inside the binary (distroless has none)

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpsurl"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

var mexicoCity = func() *time.Location {
	if loc, err := time.LoadLocation("America/Mexico_City"); err == nil {
		return loc
	}
	return time.FixedZone("CST", -6*60*60)
}()

// Validate cleans an Input and checks it; now is the server's clock. The date against the birth is the repository's, with the
// child's row locked. Every error is a fixed code that never repeats what was written.
func Validate(in Input, now time.Time) (Cleaned, ValidationErrors) {
	var errs ValidationErrors
	check := func(field, code string) bool {
		if code != "" {
			errs = append(errs, httpx.FieldError{Field: field, Message: code})
		}
		return code == ""
	}
	var c Cleaned
	c.Title = strings.TrimSpace(in.Title)
	check("title", textCode(c.Title, maxTitle, true))
	check("type", typeCode(in.Type))
	c.Type = in.Type
	if date, code := parseStudyDate(in.StudyDate, now); check("studyDate", code) {
		c.StudyDate = date
	}
	c.Place = optionalText(in.Place, maxPlace, "place", check)
	c.Note = optionalText(in.Note, maxNote, "note", check)
	c.Links = cleanLinks(in.Links, check)
	return c, errs
}

type checkFn func(field, code string) bool

func typeCode(t string) string {
	if !types[t] {
		return CodeInvalid
	}
	return ""
}

// textCode is the code of a trimmed text: empty (only when it is required) or longer than max characters.
func textCode(s string, max int, required bool) string {
	switch {
	case s == "" && required:
		return CodeRequired
	case utf8.RuneCountInString(s) > max:
		return CodeTooLong
	}
	return ""
}

// optionalText trims; an empty text is nil and a too long one is a field error.
func optionalText(raw string, max int, field string, check checkFn) *string {
	s := strings.TrimSpace(raw)
	if s == "" || !check(field, textCode(s, max, false)) {
		return nil
	}
	return &s
}

func parseStudyDate(raw string, now time.Time) (time.Time, string) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, CodeRequired
	}
	d, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return time.Time{}, CodeInvalid
	}
	y, m, day := now.In(mexicoCity).Date()
	if d.After(time.Date(y, m, day, 0, 0, 0, 0, time.UTC)) {
		return time.Time{}, CodeFuture
	}
	return d, ""
}

func cleanLinks(in []LinkInput, check checkFn) []Link {
	var out []Link
	for _, l := range in {
		raw := strings.TrimSpace(l.URL)
		host, err := httpsurl.CheckLink(raw)
		if !check("link", codeIf(err != nil, CodeInvalid)) {
			continue
		}
		link := Link{URL: raw, Host: host}
		if id, err := uuid.Parse(l.ID); err == nil {
			link.ID = &id
		}
		link.Name = optionalText(l.Name, maxLinkName, "linkName", check)
		out = append(out, link)
	}
	return out
}

func codeIf(cond bool, code string) string {
	if cond {
		return code
	}
	return ""
}

// CleanFileName makes the name a parent's device gave a file safe to keep and show: no slash, backslash or control character, at
// most 120 characters; an empty result becomes «Foto» (kind photo) or «Documento.pdf».
func CleanFileName(name, kind string) string {
	var b strings.Builder
	for _, r := range name {
		if r != '/' && r != '\\' && !unicode.IsControl(r) {
			b.WriteRune(r)
		}
	}
	s := strings.TrimSpace(b.String())
	if utf8.RuneCountInString(s) > maxFileName {
		s = string([]rune(s)[:maxFileName])
	}
	switch {
	case s != "":
		return s
	case kind == IntentPDF || kind == KindPDF:
		return "Documento.pdf"
	}
	return "Foto"
}
