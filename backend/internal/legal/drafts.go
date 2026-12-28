package legal

import (
	"fmt"
	"strings"
)

// CheckDrafts refuses to start when a text in force is a draft (not reviewed by a lawyer): only on a developer's computer
// (localFrontend) or with LEGAL_ALLOW_DRAFTS=true, which is for DEV and never for production (specs/111, R10). Forgetting
// the variable leaves the previous version of the API serving, which is the safe outcome.
func CheckDrafts(c *Catalog, allowFlag string, localFrontend bool) error {
	drafts := c.Drafts()
	if len(drafts) == 0 || localFrontend || strings.EqualFold(strings.TrimSpace(allowFlag), "true") {
		return nil
	}
	return fmt.Errorf("the legal texts in force are drafts (%s): set LEGAL_ALLOW_DRAFTS=true only in a test environment, never in production", strings.Join(drafts, ", "))
}
