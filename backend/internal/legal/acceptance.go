package legal

import (
	"errors"
	"net/http"
)

// Acceptance is the `legalAcceptance` object a client sends: the versions it showed and the three boxes (contracts/api.md).
type Acceptance struct {
	TermsVersion              string `json:"termsVersion" example:"2026-12-28"`
	PrivacyVersion            string `json:"privacyVersion" example:"2026-12-28"`
	ConsentVersion            string `json:"consentVersion" example:"2026-12-28"`
	AcceptsDocuments          bool   `json:"acceptsDocuments" example:"true"`
	ConsentsHealthData        bool   `json:"consentsHealthData" example:"true"`
	DeclaresAdultAndAuthority bool   `json:"declaresAdultAndAuthority" example:"true"`
} // @name LegalAcceptanceRequest

var (
	ErrAcceptanceRequired   = errors.New("the acceptance of the legal documents is required")
	ErrAcceptanceIncomplete = errors.New("all three boxes must be marked")
	ErrVersionOutdated      = errors.New("the accepted version is not the one in force")
)

// Validate turns what a client sent into the versions to record: the three boxes marked and the versions in force.
func (c *Catalog) Validate(a *Acceptance) (Versions, error) {
	if a == nil {
		return Versions{}, ErrAcceptanceRequired
	}
	if !a.AcceptsDocuments || !a.ConsentsHealthData || !a.DeclaresAdultAndAuthority {
		return Versions{}, ErrAcceptanceIncomplete
	}
	versions := Versions{Terms: a.TermsVersion, Privacy: a.PrivacyVersion, Consent: a.ConsentVersion}
	if versions != c.Current() {
		return Versions{}, ErrVersionOutdated
	}
	return versions, nil
}

// Problem is the response of each error of Validate. The messages are shown as they are by an app that does not know the
// code, so they are in Spanish.
func Problem(err error) (status int, code, message string) {
	switch {
	case errors.Is(err, ErrAcceptanceRequired):
		return http.StatusBadRequest, "legal_acceptance_required", "Actualiza la app para crear tu cuenta."
	case errors.Is(err, ErrAcceptanceIncomplete):
		return http.StatusBadRequest, "legal_acceptance_incomplete", "Marca las tres casillas para continuar."
	}
	return http.StatusConflict, "legal_version_outdated", "Los documentos cambiaron. Revísalos y acéptalos de nuevo."
}
