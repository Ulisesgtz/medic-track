package legal

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidate(t *testing.T) {
	c := newSample().mustLoad(t)
	good := func() *Acceptance {
		return &Acceptance{TermsVersion: "2027-01-01", PrivacyVersion: "2027-01-01", ConsentVersion: "2027-01-01",
			AcceptsDocuments: true, ConsentsHealthData: true, DeclaresAdultAndAuthority: true}
	}

	v, err := c.Validate(good())
	require.NoError(t, err)
	require.Equal(t, c.Current(), v)

	_, err = c.Validate(nil)
	require.ErrorIs(t, err, ErrAcceptanceRequired)

	for name, unmark := range map[string]func(a *Acceptance){
		"documents":   func(a *Acceptance) { a.AcceptsDocuments = false },
		"health data": func(a *Acceptance) { a.ConsentsHealthData = false },
		"declaration": func(a *Acceptance) { a.DeclaresAdultAndAuthority = false },
	} {
		a := good()
		unmark(a)
		a.TermsVersion = "old" // the missing box is told first
		_, err = c.Validate(a)
		require.ErrorIs(t, err, ErrAcceptanceIncomplete, name)
	}

	for name, change := range map[string]func(a *Acceptance){
		"terms":   func(a *Acceptance) { a.TermsVersion = "2026-01-01" },
		"privacy": func(a *Acceptance) { a.PrivacyVersion = "" },
		"consent": func(a *Acceptance) { a.ConsentVersion = "invented" },
	} {
		a := good()
		change(a)
		_, err = c.Validate(a)
		require.ErrorIs(t, err, ErrVersionOutdated, name)
	}
}

func TestProblem(t *testing.T) {
	for err, want := range map[error]struct {
		status int
		code   string
	}{
		ErrAcceptanceRequired:   {http.StatusBadRequest, "legal_acceptance_required"},
		ErrAcceptanceIncomplete: {http.StatusBadRequest, "legal_acceptance_incomplete"},
		ErrVersionOutdated:      {http.StatusConflict, "legal_version_outdated"},
	} {
		status, code, message := Problem(err)
		require.Equal(t, want.status, status)
		require.Equal(t, want.code, code)
		require.NotEmpty(t, message)
	}
	_, _, message := Problem(ErrAcceptanceRequired)
	require.Equal(t, "Actualiza la app para crear tu cuenta.", message)
}
