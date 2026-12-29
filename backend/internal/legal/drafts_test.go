package legal

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCheckDrafts(t *testing.T) {
	draft := newSample()
	draft.add(Terms, "2027-02-01", true, "x")["draft"] = true
	draft.add(Consent, "2027-02-01", true, "x")["draft"] = true
	c := draft.mustLoad(t)

	require.NoError(t, CheckDrafts(c, "", true), "a developer's computer")
	require.NoError(t, CheckDrafts(c, "true", false), "DEV, with permission")
	require.NoError(t, CheckDrafts(c, " TRUE ", false))
	for _, flag := range []string{"", "false", "yes", "1"} {
		err := CheckDrafts(c, flag, false)
		require.ErrorContains(t, err, "LEGAL_ALLOW_DRAFTS", flag)
		require.ErrorContains(t, err, "terms, consent")
	}
	require.NoError(t, CheckDrafts(newSample().mustLoad(t), "", false), "final texts start anywhere")
}
