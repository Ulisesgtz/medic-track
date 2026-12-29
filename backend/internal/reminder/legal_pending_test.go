package reminder_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// specs/111 D9 (FR-029): an owner who has not accepted the documents in force keeps getting the reminders, and so does
// whoever else of the family follows the treatment. Never accepted and accepted an old version are both «pending».
func TestService_Tick_APendingAcceptanceStopsNoReminder(t *testing.T) {
	now := uniqueNow()
	sender := &fakeSender{}
	svc, repo := newService(t, sender, now)
	pool := testPool(t)
	owner := newFamily(t, pool, nil) // inserted directly: it never accepted
	caregiver := owner.addMember(t, pool, "caregiver", "active", nil)
	_, err := pool.Exec(context.Background(), `INSERT INTO legal_acceptances (account_id, terms_version, privacy_version, consent_version)
		VALUES ($1, '2000-01-01', '2000-01-01', '2000-01-01')`, caregiver.accountID)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM legal_acceptances WHERE account_id = $1`, caregiver.accountID)
	})
	ownerPhone := ready(t, owner, repo, now)
	caregiverPhone := ready(t, caregiver, repo, now)
	owner.dose(t, pool, now.Add(-time.Minute), false)

	delivered, err := svc.Tick(context.Background())
	require.NoError(t, err)
	require.Equal(t, 2, delivered)
	require.Len(t, sender.sentTo(ownerPhone.ID), 1)
	require.Len(t, sender.sentTo(caregiverPhone.ID), 1)
}
