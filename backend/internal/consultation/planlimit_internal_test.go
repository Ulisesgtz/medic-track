package consultation

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// specs/105: every reason of the free plan has its own wording, and the doctor's link is one of them.
func TestPlanLimitBody_NamesEveryReason(t *testing.T) {
	messages := map[string]string{}
	for _, reason := range []string{
		PlanLimitActiveTreatment, PlanLimitRecordOnly, PlanLimitHistorySearch, PlanLimitPDFExport,
		PlanLimitOwnConsultations, PlanLimitDoctorLink,
	} {
		body := planLimitBody(reason)
		require.Equal(t, "freemium_consultation_limit_exceeded", body["error"])
		require.Equal(t, reason, body["reason"])
		require.NotContains(t, messages, body["message"], "each reason has its own message: %s", reason)
		messages[body["message"]] = reason
	}
	require.Equal(t, "doctor_link", PlanLimitDoctorLink)
	require.Equal(t, "Sharing a read-only link with the doctor is part of the paid plan", planLimitBody(PlanLimitDoctorLink)["message"])
}

func TestPlanLimitBody_IsExported(t *testing.T) {
	require.Equal(t, planLimitBody(PlanLimitDoctorLink), PlanLimitBody(PlanLimitDoctorLink))
}
