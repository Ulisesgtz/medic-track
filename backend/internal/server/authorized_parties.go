package server

import (
	"net/url"
	"strings"
)

// AuthorizedPartiesWarning is the console warning for a deployed API that does not say which origins may use its sessions
// (CLERK_AUTHORIZED_PARTIES empty, specs/037): any origin of the Clerk instance would be accepted. It is "" when there is
// nothing to warn about — a developer's machine (no FRONTEND_ORIGIN, or one on localhost) or a list that is set. Only a
// warning: the API still starts.
func AuthorizedPartiesWarning(frontendOrigin, parties string) string {
	if strings.TrimSpace(parties) != "" || strings.TrimSpace(frontendOrigin) == "" {
		return ""
	}
	u, err := url.Parse(strings.TrimSpace(frontendOrigin))
	if err == nil {
		switch u.Hostname() {
		case "localhost", "127.0.0.1", "::1":
			return ""
		}
	}
	return "WARNING: FRONTEND_ORIGIN is a deployed address but CLERK_AUTHORIZED_PARTIES is empty: sessions Clerk issued to any other origin are accepted. Set CLERK_AUTHORIZED_PARTIES to the frontend's origin (e.g. " + strings.TrimRight(strings.TrimSpace(frontendOrigin), "/") + ")"
}
