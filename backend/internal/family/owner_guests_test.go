package family_test

import (
	"context"
	"net/http"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
)

// specs/096-familia-doble-cobro: a person who owns a family with people (or pending invitations) in it can't go to another
// family without telling them, and the locks that make this hold when two things happen at once.

// invite makes `owner` invite `to` and returns the invitation's id and the token payload of its link.
func (e *env) invite(t *testing.T, owner, to person, role string) (id, payload string) {
	t.Helper()
	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations", invitePayload(to.email, role))
	require.Equal(t, http.StatusCreated, code, out)
	return out["id"].(string), tokenPayload(out["token"].(string))
}

func (e *env) activeMembers(t *testing.T, accountID uuid.UUID) int {
	t.Helper()
	var n int
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT count(*) FROM family_members WHERE account_id = $1 AND status = 'active'`, accountID).Scan(&n))
	return n
}

func (e *env) invitationStatus(t *testing.T, id string) string {
	t.Helper()
	var s string
	require.NoError(t, e.pool.QueryRow(context.Background(), `SELECT status FROM family_invitations WHERE id = $1`, id).Scan(&s))
	return s
}

func TestAccept_AnOwnerWithAnActiveMemberCannotJoinAnotherFamily(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	owner := e.newPerson(t, account.PlanPaid, true)
	guest := e.newPerson(t, account.PlanFree, true)
	e.join(t, owner, guest, "caregiver")
	invID, payload := e.invite(t, other, owner, "tutor")

	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", payload)

	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "owner_has_guests", out["error"])
	require.Equal(t, 0, e.activeMembers(t, owner.accountID), "no membership was made")
	require.Equal(t, "pending", e.invitationStatus(t, invID), "the invitation is still waiting")
	for _, entry := range e.log.all() {
		if entry.HTTPStatus != nil {
			require.NotEqual(t, http.StatusInternalServerError, *entry.HTTPStatus)
		}
	}
}

func TestAccept_AnOwnerWithOnlyAPendingInvitationCannotJoinAnotherFamily(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	owner := e.newPerson(t, account.PlanPaid, true)
	pending := e.newPerson(t, account.PlanFree, true)
	e.invite(t, owner, pending, "caregiver")
	_, payload := e.invite(t, other, owner, "tutor")

	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", payload)

	require.Equal(t, http.StatusConflict, code)
	require.Equal(t, "owner_has_guests", out["error"])
}

func TestAccept_AnOwnerWhoseOnlyInvitationExpiredCanJoinAnotherFamily(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	owner := e.newPerson(t, account.PlanPaid, true)
	pending := e.newPerson(t, account.PlanFree, true)
	oldID, _ := e.invite(t, owner, pending, "caregiver")
	_, err := e.pool.Exec(context.Background(), `UPDATE family_invitations SET expires_at = now() - interval '1 minute' WHERE id = $1`, oldID)
	require.NoError(t, err)
	_, payload := e.invite(t, other, owner, "tutor")

	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", payload)

	require.Equal(t, http.StatusOK, code, out)
}

func TestAccept_AnOwnerWithNobodyInTheirFamilyAndAPersonWithoutOneCanJoin(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	owner := e.newPerson(t, account.PlanPaid, true)
	plain := e.newPerson(t, account.PlanFree, true)
	_, p1 := e.invite(t, other, owner, "tutor")
	_, p2 := e.invite(t, other, plain, "tutor")

	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", p1)
	require.Equal(t, http.StatusOK, code, out)
	code, out = e.do(t, plain.clerkID, http.MethodPost, "/family/invitations/accept", p2)
	require.Equal(t, http.StatusOK, code, out)
}

func TestOwnerHasGuests_SameRuleForThePreviewsQuestion(t *testing.T) {
	e := newEnv(t)
	owner := e.newPerson(t, account.PlanPaid, true)
	ctx := context.Background()

	has, err := e.repo.OwnerHasGuests(ctx, owner.accountID)
	require.NoError(t, err)
	require.False(t, has, "nobody in the family")

	pendingID, _ := e.invite(t, owner, e.newPerson(t, account.PlanFree, true), "caregiver")
	has, err = e.repo.OwnerHasGuests(ctx, owner.accountID)
	require.NoError(t, err)
	require.True(t, has, "a pending invitation")

	_, err = e.pool.Exec(ctx, `UPDATE family_invitations SET expires_at = now() - interval '1 minute' WHERE id = $1`, pendingID)
	require.NoError(t, err)
	has, err = e.repo.OwnerHasGuests(ctx, owner.accountID)
	require.NoError(t, err)
	require.False(t, has, "an expired one doesn't count")

	e.join(t, owner, e.newPerson(t, account.PlanFree, true), "caregiver")
	has, err = e.repo.OwnerHasGuests(ctx, owner.accountID)
	require.NoError(t, err)
	require.True(t, has, "an active member")
}

func TestPreview_OwnerHasGuestsOnlyForTheSessionsOwnAccount(t *testing.T) {
	e := newEnv(t)
	withGuests := e.newPerson(t, account.PlanPaid, true)
	e.join(t, withGuests, e.newPerson(t, account.PlanFree, true), "caregiver")
	alone := e.newPerson(t, account.PlanFree, true)
	invitedByAnother := func(to person) string { // each invitation from a family of its own: they hold few places
		_, payload := e.invite(t, e.newPerson(t, account.PlanPaid, true), to, "tutor")
		return payload
	}
	preview := func(p person, to person) map[string]any {
		payload := invitedByAnother(to)
		code, out := e.do(t, p.clerkID, http.MethodPost, "/family/invitations/preview", payload)
		require.Equal(t, http.StatusOK, code, out)
		return out
	}

	require.Equal(t, true, preview(withGuests, withGuests)["ownerHasGuests"])
	require.Equal(t, false, preview(alone, alone)["ownerHasGuests"])

	// No account: the answer is false, never an error.
	ghost := "user_ghost_" + uuid.NewString()
	target := e.newPerson(t, account.PlanFree, true)
	e.emails[ghost] = target.email
	payload := invitedByAnother(target)
	code, out := e.do(t, ghost, http.MethodPost, "/family/invitations/preview", payload)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, true, out["emailMatches"])
	require.Equal(t, false, out["ownerHasGuests"])

	// An e-mail that isn't the invited one learns nothing about its own account.
	payload = invitedByAnother(e.newPerson(t, account.PlanFree, true))
	code, out = e.do(t, withGuests.clerkID, http.MethodPost, "/family/invitations/preview", payload)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, false, out["emailMatches"])
	require.Equal(t, false, out["ownerHasGuests"])
	require.Contains(t, out, "ownerHasGuests", "always present")
}

func TestCreateInvitation_AnOwnerWhoIsAlreadyAMemberOfAnotherFamilyGetsNothingCreated(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	member := e.newPerson(t, account.PlanPaid, true)
	e.join(t, other, member, "caregiver")
	ctx := context.Background()

	// The service decided the family before the person joined another one: the repository decides again under the lock.
	_, err := e.repo.CreateInvitation(ctx, member.accountID, member.accountID, "nuevo."+uuid.NewString()+"@example.com",
		family.RoleCaregiver, nil, family.HashToken("x"), family.EmailRequest{})

	require.ErrorIs(t, err, family.ErrAlreadyInFamily)
	has, err := e.repo.OwnerHasGuests(ctx, member.accountID)
	require.NoError(t, err)
	require.False(t, has, "nothing was left hanging in the family they no longer own")
}

func TestOwnerWithoutGuestsAcceptingAndInvitingAtOnceNeverEndsWithBoth(t *testing.T) {
	for i := 0; i < 10; i++ {
		e := newEnv(t)
		other := e.newPerson(t, account.PlanPaid, true)
		owner := e.newPerson(t, account.PlanPaid, true)
		target := e.newPerson(t, account.PlanFree, true)
		_, payload := e.invite(t, other, owner, "tutor")

		start := make(chan struct{})
		var wg sync.WaitGroup
		var acceptCode, inviteCode int
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			acceptCode, _ = e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", payload)
		}()
		go func() {
			defer wg.Done()
			<-start
			inviteCode, _ = e.do(t, owner.clerkID, http.MethodPost, "/family/invitations", invitePayload(target.email, "caregiver"))
		}()
		close(start)
		wg.Wait()

		has, err := e.repo.OwnerHasGuests(context.Background(), owner.accountID)
		require.NoError(t, err)
		require.False(t, e.activeMembers(t, owner.accountID) == 1 && has,
			"run %d: owner joined another family AND kept an invitation (accept %d, invite %d)", i, acceptCode, inviteCode)
		require.NotEqual(t, http.StatusInternalServerError, acceptCode)
		require.NotEqual(t, http.StatusInternalServerError, inviteCode)
	}
}

func TestTwoOwnersWhoInvitedEachOtherAcceptingAtOnceBothAreRefusedWithoutADeadlock(t *testing.T) {
	for i := 0; i < 10; i++ {
		e := newEnv(t)
		a := e.newPerson(t, account.PlanPaid, true)
		b := e.newPerson(t, account.PlanPaid, true)
		_, toB := e.invite(t, a, b, "tutor")
		_, toA := e.invite(t, b, a, "tutor")

		start := make(chan struct{})
		var wg sync.WaitGroup
		codes := make([]int, 2)
		bodies := make([]map[string]any, 2)
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			codes[0], bodies[0] = e.do(t, a.clerkID, http.MethodPost, "/family/invitations/accept", toA)
		}()
		go func() {
			defer wg.Done()
			<-start
			codes[1], bodies[1] = e.do(t, b.clerkID, http.MethodPost, "/family/invitations/accept", toB)
		}()
		close(start)
		wg.Wait()

		for j := range codes {
			require.Equal(t, http.StatusConflict, codes[j], "run %d: %v", i, bodies[j])
			require.Equal(t, "owner_has_guests", bodies[j]["error"])
		}
	}
}

func TestOwnerHasGuests_ADatabaseFailureIsAnErrorNotAnAnswer(t *testing.T) {
	e := newEnv(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	has, err := e.repo.OwnerHasGuests(ctx, uuid.New())

	require.Error(t, err)
	require.False(t, has)
}

func TestResend_AnOwnerWhoMovedToAnotherFamilyCannotResendTheOldInvitation(t *testing.T) {
	e := newEnv(t)
	other := e.newPerson(t, account.PlanPaid, true)
	owner := e.newPerson(t, account.PlanPaid, true)
	target := e.newPerson(t, account.PlanFree, true)
	ctx := context.Background()
	oldID, _ := e.invite(t, owner, target, "caregiver")
	// The invitation expired, so it no longer counts as a guest and the owner may accept another family.
	_, err := e.pool.Exec(ctx, `UPDATE family_invitations SET expires_at = now() - interval '1 day' WHERE id = $1`, oldID)
	require.NoError(t, err)
	_, payload := e.invite(t, other, owner, "tutor")
	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/accept", payload)
	require.Equal(t, http.StatusOK, code, out)

	var before []byte
	require.NoError(t, e.pool.QueryRow(ctx, `SELECT token_hash FROM family_invitations WHERE id = $1`, oldID).Scan(&before))
	// The service decided the family before the move: the repository decides again under the lock.
	_, err = e.repo.Resend(ctx, owner.accountID, uuid.MustParse(oldID), family.HashToken("nuevo"), family.EmailRequest{})

	require.ErrorIs(t, err, family.ErrAlreadyInFamily)
	var after []byte
	require.NoError(t, e.pool.QueryRow(ctx, `SELECT token_hash FROM family_invitations WHERE id = $1`, oldID).Scan(&after))
	require.Equal(t, before, after, "the row was not changed")
}

func TestResend_APaidOwnerWithoutAnotherFamilyStillResends(t *testing.T) {
	e := newEnv(t)
	owner := e.newPerson(t, account.PlanPaid, true)
	target := e.newPerson(t, account.PlanFree, true)
	id, _ := e.invite(t, owner, target, "caregiver")

	code, out := e.do(t, owner.clerkID, http.MethodPost, "/family/invitations/"+id+"/resend", "")

	require.Equal(t, http.StatusOK, code, out)
}
