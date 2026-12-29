package legal

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestState_Response(t *testing.T) {
	never, err := json.Marshal(State{Status: StatusNever}.Response())
	require.NoError(t, err)
	require.JSONEq(t, `{"status":"never","acceptedAt":null,"termsVersion":null,"privacyVersion":null,"changes":[]}`, string(never))

	at := time.Date(2027, 2, 3, 12, 4, 5, 0, time.FixedZone("CDMX", -6*3600))
	outdated, err := json.Marshal(State{
		Status:   StatusOutdated,
		Accepted: &Record{Versions: first, AcceptedAt: at},
		Changes:  []Change{{Document: Privacy, Version: "2027-06-10", Material: true, Summary: "Proveedor"}},
	}.Response())
	require.NoError(t, err)
	require.JSONEq(t, `{"status":"outdated","acceptedAt":"2027-02-03T18:04:05Z","termsVersion":"2027-01-01","privacyVersion":"2027-01-01",
		"changes":[{"document":"privacy","version":"2027-06-10","material":true,"summary":"Proveedor"}]}`, string(outdated))
}
