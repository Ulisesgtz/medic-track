// Package httpsurl is the one rule for a link a parent typed that the app later puts behind a tap (an appointment's place, a
// doctor's map): an https address with a host and no user. Anything else (javascript:, data:, http:) is never stored.
package httpsurl

import "net/url"

// Valid reports whether raw is an https address with a host and no user info.
func Valid(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil
}
