package legal

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// The limits of the catalog's rules (specs/111, what the mutation run found unchecked).

func TestVersions_CompleteNeedsTheThree(t *testing.T) {
	all := Versions{Terms: "2027-01-01", Privacy: "2027-01-01", Consent: "2027-01-01"}
	require.True(t, all.Complete())
	for _, v := range []Versions{
		{Privacy: all.Privacy, Consent: all.Consent},
		{Terms: all.Terms, Consent: all.Consent},
		{Terms: all.Terms, Privacy: all.Privacy},
	} {
		require.False(t, v.Complete(), v)
	}
}

// Several versions of the same day are ordered by their number, also past one digit.
func TestLoad_VersionsOfOneDayInOrder(t *testing.T) {
	s := newSample()
	for _, v := range []string{"2027-02-01", "2027-02-01-2", "2027-02-01-3", "2027-02-01-9", "2027-02-01-10"} {
		s.add(Terms, v, false, "cambio")
	}
	require.Equal(t, "2027-02-01-10", s.mustLoad(t).Current().Terms)
}

func TestLoad_ASummaryOfTheLongestLengthIsAccepted(t *testing.T) {
	s := newSample()
	s.add(Terms, "2027-02-01", true, strings.Repeat("á", maxSummary))
	s.mustLoad(t)
}

func TestStripDocument_OnlyTheFirstTitleIsDropped(t *testing.T) {
	require.Equal(t, "## Uno\n\n# Otro\n", StripDocument("# Título\n## Uno\n\n# Otro\n"))
	require.Equal(t, "## Uno\nTexto\n", StripDocument("## Uno\nTexto\n"), "a text without title keeps its first line")
}

// The first version of a list has no summary: it is never a change, not even since a version that is no longer listed.
func TestChanges_TheFirstVersionIsNeverAChange(t *testing.T) {
	c := newSample().mustLoad(t)

	require.Empty(t, c.Changes(Versions{Terms: "gone", Privacy: "gone", Consent: "gone"}))
}
