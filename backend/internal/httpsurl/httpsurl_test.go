package httpsurl_test

import (
	"strings"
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
		"https://[2001:4860:4860::8888]/": true,  // an IPv6 literal is no domain name
		"https://192.168.1.10:8080/x":     true,
		"https://x.example/a b":           false, // an inner space
		"https://x.example/a\tb":          false, // a control character
		"https://x.example/\u200b":        false, // an invisible format character
		`https://x.example\y`:             false, // a backslash
		"https://x.example:0/":            false,
		"https://x.example:99999/":        false,
		"https:opaque":                    false,
		"https://-.example/":              false, // a host that is not valid IDNA
	}
	for raw, want := range cases {
		if got := httpsurl.Valid(raw); got != want {
			t.Errorf("Valid(%q) = %v, want %v", raw, got, want)
		}
	}
}

func TestCheckLink(t *testing.T) {
	long := "https://example.com/" + strings.Repeat("a", 2000-len("https://example.com/")+1)
	ok := map[string]string{
		"https://maps.app.goo.gl/abc":              "maps.app.goo.gl",
		"https://Hospital.EXAMPLE/Visor?id=1":      "hospital.example",
		"https://imagenes.hospital.example:8443/x": "imagenes.hospital.example",
		"https://x.example:1/":                     "x.example",
		"https://x.example:65535/":                 "x.example",
		"https://x.example:/":                      "x.example", // an empty port is no port
		"https://[2001:4860:4860::8888]/":           "2001:4860:4860::8888",
		"https://192.168.1.10:8080/x":              "192.168.1.10",
		"https://Imágenes.example":                 "xn--imgenes-iwa.example",
		"https://аpple.example":                    "xn--pple-43d.example", // the first letter is Cyrillic
		"https://example.com/" + strings.Repeat("a", 2000-len("https://example.com/")): "example.com",
	}
	for raw, host := range ok {
		got, err := httpsurl.CheckLink(raw)
		if err != nil || got != host {
			t.Errorf("CheckLink(%q) = %q, %v; want %q", raw, got, err, host)
		}
	}
	bad := []string{
		"", "http://x.example", "javascript:alert(1)", "data:text/html,x", "//x", "https://", "mailto:a@b.c",
		"https://a:b@x.example", "https://a@x.example", `https://x\@y`, "https://x.example/a\tb", "https://x.example/\n",
		"https://x.example/a b", " https://x.example", "https://x.example/\u200b", "https://x.example/\u0007", "https://x.example/\u2028",
		long, "https:opaque", "https://x.example:99999999999999999999",
		"https://x.example:0/", "https://x.example:65536/",
	}
	for _, raw := range bad {
		if host, err := httpsurl.CheckLink(raw); err == nil {
			t.Errorf("CheckLink(%q) accepted with host %q", raw, host)
		}
	}
}
