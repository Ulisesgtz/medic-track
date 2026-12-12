package doctors_test

import (
	"strings"
	"testing"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

func fieldCodes(errs doctors.ValidationErrors) map[string]string {
	out := map[string]string{}
	for _, e := range errs {
		out[e.Field] = e.Message
	}
	return out
}

func validateOnly(in doctors.Input) doctors.ValidationErrors {
	_, errs := doctors.Validate(in)
	return errs
}

func TestValidate_TrimsAndKeepsAGoodDoctor(t *testing.T) {
	in, errs := doctors.Validate(doctors.Input{
		Name: "  Dra. Laura Méndez ", Specialty: " Pediatra ", Place: " Hospital Ángeles ", Address: " Av. Patria 1555 ",
		MapsURL: " https://maps.app.goo.gl/abc ", Note: " tarda en contestar ",
		Phones: []doctors.Phone{{Number: " +52 (33) 1234-5678 ", Label: " Consultorio "}, {Number: "33.1234.5678"}},
	})
	if len(errs) != 0 {
		t.Fatalf("unexpected errors: %v", errs)
	}
	if in.Name != "Dra. Laura Méndez" || in.Specialty != "Pediatra" || in.Place != "Hospital Ángeles" || in.MapsURL != "https://maps.app.goo.gl/abc" {
		t.Errorf("not trimmed: %+v", in)
	}
	if in.Phones[0].Number != "+52 (33) 1234-5678" || in.Phones[0].Label != "Consultorio" || len(in.Phones) != 2 {
		t.Errorf("phones not trimmed: %+v", in.Phones)
	}
}

func TestValidate_OnlyTheNameIsRequired(t *testing.T) {
	if errs := validateOnly(doctors.Input{Name: "Dr. X"}); len(errs) != 0 {
		t.Errorf("a name alone must do: %v", errs)
	}
	for _, name := range []string{"", "   "} {
		if fieldCodes(validateOnly(doctors.Input{Name: name}))["name"] != "required" {
			t.Errorf("name %q must be required", name)
		}
	}
}

func TestValidate_LengthLimitsAreInLetters(t *testing.T) {
	over := func(n int) string { return strings.Repeat("ñ", n) }
	cases := map[string]doctors.Input{
		"name":      {Name: over(201)},
		"specialty": {Name: "a", Specialty: over(81)},
		"place":     {Name: "a", Place: over(201)},
		"address":   {Name: "a", Address: over(301)},
		"note":      {Name: "a", Note: over(501)},
	}
	for field, in := range cases {
		if got := fieldCodes(validateOnly(in))[field]; got != "too_long" {
			t.Errorf("%s: %q", field, got)
		}
	}
	atLimit := doctors.Input{Name: over(200), Specialty: over(80), Place: over(200), Address: over(300), Note: over(500)}
	if errs := validateOnly(atLimit); len(errs) != 0 {
		t.Errorf("exactly the limit is fine: %v", errs)
	}
}

func TestValidate_MapsURL(t *testing.T) {
	for _, u := range []string{"http://x.com", "javascript:alert(1)", "https://u:p@x.com", "ftp://x.com", "https://x.com/a b", "https://x.com/\u200b", `https://x.com\y`, "https://x.com:0/", "https://x.com:99999/"} {
		if got := fieldCodes(validateOnly(doctors.Input{Name: "a", MapsURL: u}))["mapsUrl"]; got != "invalid" {
			t.Errorf("%q: %q", u, got)
		}
	}
	long := "https://x.com/" + strings.Repeat("a", 500)
	if got := fieldCodes(validateOnly(doctors.Input{Name: "a", MapsURL: long}))["mapsUrl"]; got != "too_long" {
		t.Errorf("long url: %q", got)
	}
}

func TestValidate_Phones(t *testing.T) {
	bad := map[string]string{
		"123456":                "invalid", // 6 digits
		"1234567890123456":      "invalid", // 16 digits
		"33 12ab 5678":          "invalid",
		"33+1234567":            "invalid", // + not at the start
		"tel 3312345678":        "invalid",
		strings.Repeat("1", 31): "too_long",
	}
	for number, code := range bad {
		errs := fieldCodes(validateOnly(doctors.Input{Name: "a", Phones: []doctors.Phone{{Number: number}}}))
		if errs["phones[0].number"] != code {
			t.Errorf("%q: %v", number, errs)
		}
	}
	for _, ok := range []string{"1234567", "123456789012345", "+52 33 1234 5678", "(33) 1234-5678"} {
		if errs := validateOnly(doctors.Input{Name: "a", Phones: []doctors.Phone{{Number: ok}}}); len(errs) != 0 {
			t.Errorf("%q should pass: %v", ok, errs)
		}
	}
}

func TestValidate_PhoneRows(t *testing.T) {
	// A label with no number is an error on the number; empty rows vanish; the label is capped.
	errs := fieldCodes(validateOnly(doctors.Input{Name: "a", Phones: []doctors.Phone{
		{Number: "3312345678", Label: strings.Repeat("x", 31)}, {Label: "Urgencias"}}}))
	if errs["phones[0].label"] != "too_long" || errs["phones[1].number"] != "required" {
		t.Errorf("%v", errs)
	}
	in, errs2 := doctors.Validate(doctors.Input{Name: "a", Phones: []doctors.Phone{{}, {Number: "3312345678"}, {Number: " "}}})
	if len(errs2) != 0 || len(in.Phones) != 1 {
		t.Errorf("empty rows must vanish: %+v %v", in.Phones, errs2)
	}
	three := []doctors.Phone{{Number: "3312345678"}, {Number: "3312345679"}, {Number: "3312345670"}}
	if got := fieldCodes(validateOnly(doctors.Input{Name: "a", Phones: three}))["phones"]; got != "too_long" {
		t.Errorf("three phones: %q", got)
	}
}

func TestValidate_ErrorsNeverRepeatTheValue(t *testing.T) {
	secret := "SECRETO-12345"
	errs := validateOnly(doctors.Input{Name: "", Specialty: strings.Repeat(secret, 20), MapsURL: "http://" + secret,
		Phones: []doctors.Phone{{Number: secret}}})
	if len(errs) == 0 {
		t.Fatal("expected errors")
	}
	for _, e := range errs {
		if strings.Contains(e.Field+e.Message+errs.Error(), secret) {
			t.Errorf("error repeats the value: %+v", e)
		}
	}
}
