package httpsurl_test

import (
	"testing"

	"github.com/Ulisesgtz/medic-track/backend/internal/httpsurl"
)

func TestValid(t *testing.T) {
	cases := map[string]bool{
		"https://maps.app.goo.gl/abc":     true,
		"https://www.google.com/maps?q=x": true,
		"http://maps.app.goo.gl/abc":      false,
		"javascript:alert(1)":             false,
		"data:text/html,x":                false,
		"https://":                        false,
		"https://user:pw@evil.example/":   false,
		"//evil.example":                  false,
		"not a url":                       false,
		"":                                false,
		"https://a b.example/":            false,
	}
	for raw, want := range cases {
		if got := httpsurl.Valid(raw); got != want {
			t.Errorf("Valid(%q) = %v, want %v", raw, got, want)
		}
	}
}
