// Package httpsurl is the one rule for a link a parent typed that the app later puts behind a tap (an appointment's place, a
// doctor's map, a document's link): an https address with a host and no user, without spaces, control or invisible characters
// or backslashes, with a valid port and host (CheckLink; Valid is its yes/no form). Anything else (javascript:, data:, http:)
// is never stored.
package httpsurl

import (
	"errors"
	"net"
	"net/url"
	"strconv"
	"strings"
	"unicode"

	"golang.org/x/net/idna"
)

// MaxLinkLength is the longest link CheckLink accepts.
const MaxLinkLength = 2000

// ErrInvalidLink is what CheckLink answers for any link it refuses: the reason is never said, so it never repeats the text.
var ErrInvalidLink = errors.New("invalid link")

// Valid reports whether raw passes CheckLink: the one rule for every link the app stores (appointments, doctors, documents).
// The callers keep their own, stricter, length limits.
func Valid(raw string) bool {
	_, err := CheckLink(raw)
	return err == nil
}

// CheckLink is the strict rule for the links a document stores (spec 103, D1-D3): 1-2000 characters, no space, control or
// invisible format character (U+200B...), no backslash, scheme https, a host, no user and no opaque part. It returns the host
// in lower case, without port and in punycode, which is what the app shows so a look-alike domain is seen for what it is.
func CheckLink(raw string) (host string, err error) {
	if n := len(raw); n == 0 || n > MaxLinkLength || strings.ContainsFunc(raw, forbiddenRune) {
		return "", ErrInvalidLink
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Opaque != "" {
		return "", ErrInvalidLink
	}
	if !validPort(u.Port()) {
		return "", ErrInvalidLink
	}
	if ip := net.ParseIP(u.Hostname()); ip != nil {
		return u.Hostname(), nil // an IP literal is no domain name: IDNA would refuse the colons of an IPv6
	}
	ascii, err := idna.Lookup.ToASCII(strings.ToLower(u.Hostname()))
	if err != nil || ascii == "" {
		return "", ErrInvalidLink
	}
	return ascii, nil
}

// validPort accepts no port or one from 1 to 65535.
func validPort(p string) bool {
	if p == "" {
		return true
	}
	n, err := strconv.Atoi(p)
	return err == nil && n >= 1 && n <= 65535
}

func forbiddenRune(r rune) bool {
	return r == '\\' || unicode.IsSpace(r) || unicode.IsControl(r) || unicode.Is(unicode.Cf, r)
}
