package account

import (
	"time"

	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
)

// legalResponse is the `legal` section of every account response (specs/111, contracts/api.md). AcceptedAt and the versions
// are those of the last acceptance, null when there is none.
type legalResponse struct {
	Status         string                `json:"status" enums:"never,outdated,accepted" example:"accepted"`
	AcceptedAt     *string               `json:"acceptedAt" example:"2027-02-03T18:04:05Z"`
	TermsVersion   *string               `json:"termsVersion" example:"2027-02-01"`
	PrivacyVersion *string               `json:"privacyVersion" example:"2027-02-01"`
	Changes        []legalChangeResponse `json:"changes"`
} // @name AccountLegalState

type legalChangeResponse struct {
	Document string `json:"document" enums:"terms,privacy,consent" example:"privacy"`
	Version  string `json:"version" example:"2027-06-10"`
	Material bool   `json:"material" example:"true"`
	Summary  string `json:"summary" example:"Agregamos un proveedor de…"`
} // @name AccountLegalChange

func toLegalResponse(state legal.State) legalResponse {
	resp := legalResponse{Status: string(state.Status), Changes: make([]legalChangeResponse, 0, len(state.Changes))}
	for _, c := range state.Changes {
		resp.Changes = append(resp.Changes, legalChangeResponse(c))
	}
	if a := state.Accepted; a != nil {
		at := a.AcceptedAt.UTC().Format(time.RFC3339)
		resp.AcceptedAt, resp.TermsVersion, resp.PrivacyVersion = &at, &a.Terms, &a.Privacy
	}
	return resp
}
