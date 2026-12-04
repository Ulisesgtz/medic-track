package family_test

import (
	"net/http"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
)

// specs/096, T017 (quickstart row 10): one person accepting the invitations of two different families at the same moment ends
// in exactly one membership: one answer is a success, the other a 409 already_in_family — never a 500 nor a row in error_logs.
func TestAccept_TwoFamiliesAtOnceForTheSamePersonLeavesExactlyOne(t *testing.T) {
	for i := 0; i < 10; i++ {
		e := newEnv(t)
		familyA := e.newPerson(t, account.PlanPaid, true)
		familyB := e.newPerson(t, account.PlanPaid, true)
		guest := e.newPerson(t, account.PlanFree, true)
		_, toA := e.invite(t, familyA, guest, "tutor")
		_, toB := e.invite(t, familyB, guest, "tutor")

		start := make(chan struct{})
		var wg sync.WaitGroup
		codes := make([]int, 2)
		bodies := make([]map[string]any, 2)
		for j, payload := range []string{toA, toB} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-start
				codes[j], bodies[j] = e.do(t, guest.clerkID, http.MethodPost, "/family/invitations/accept", payload)
			}()
		}
		close(start)
		wg.Wait()

		require.ElementsMatch(t, []int{http.StatusOK, http.StatusConflict}, codes, "run %d: %v", i, bodies)
		for j := range codes {
			if codes[j] == http.StatusConflict {
				require.Equal(t, "already_in_family", bodies[j]["error"], "run %d", i)
			}
		}
		require.Equal(t, 1, e.activeMembers(t, guest.accountID), "run %d", i)
		for _, entry := range e.log.all() {
			require.False(t, entry.HTTPStatus != nil && *entry.HTTPStatus >= 500, "run %d: a server error was logged", i)
		}
	}
}
