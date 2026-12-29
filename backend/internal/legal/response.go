package legal

import "time"

// StateResponse is the `legal` section of every account response and the answer of accepting (specs/111,
// contracts/api.md). AcceptedAt and the versions are those of the last acceptance, null when there is none.
type StateResponse struct {
	Status         string           `json:"status" enums:"never,outdated,accepted" example:"accepted"`
	AcceptedAt     *string          `json:"acceptedAt" example:"2027-02-03T18:04:05Z"`
	TermsVersion   *string          `json:"termsVersion" example:"2027-02-01"`
	PrivacyVersion *string          `json:"privacyVersion" example:"2027-02-01"`
	Changes        []ChangeResponse `json:"changes"`
} // @name AccountLegalState

// ChangeResponse is one change since what the account accepted.
type ChangeResponse struct {
	Document string `json:"document" enums:"terms,privacy,consent" example:"privacy"`
	Version  string `json:"version" example:"2027-06-10"`
	Material bool   `json:"material" example:"true"`
	Summary  string `json:"summary" example:"Agregamos un proveedor de…"`
} // @name AccountLegalChange

// Response is how a state travels.
func (s State) Response() StateResponse {
	resp := StateResponse{Status: string(s.Status), Changes: make([]ChangeResponse, 0, len(s.Changes))}
	for _, c := range s.Changes {
		resp.Changes = append(resp.Changes, ChangeResponse(c))
	}
	if a := s.Accepted; a != nil {
		at := a.AcceptedAt.UTC().Format(time.RFC3339)
		resp.AcceptedAt, resp.TermsVersion, resp.PrivacyVersion = &at, &a.Terms, &a.Privacy
	}
	return resp
}
