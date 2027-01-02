package reminder_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/childhidden"
	"github.com/Ulisesgtz/medic-track/backend/internal/deletionstate"
	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
)

// specs/115: the three claims must reach exactly the people the previous ones did. The previous condition is copied here, as it was,
// and compared pair by pair with what the claims return over the same data.

// previousFamilyJoin is the `JOIN accounts a ON …` of the claims before specs/115 (without the person's own consultations).
const previousFamilyJoin = `a.id = cand.owner_id
	   OR (cand.child_id IS NOT NULL AND EXISTS (
		SELECT 1 FROM family_members fm
		WHERE fm.account_id = a.id AND fm.family_account_id = cand.owner_id AND fm.status = 'active'
		  AND (fm.role <> 'child' OR fm.child_id = cand.child_id)
	   ))`

// previousOwnJoin is the extra branch that the medications and the appointments had.
func previousOwnJoin() string {
	return previousFamilyJoin + `
	   OR (cand.child_id IS NULL
	       AND EXISTS (SELECT 1 FROM own_consultation_reminder_optins o WHERE o.consultation_id = cand.consultation_id AND o.account_id = a.id)
	       AND (` + access.OwnLevelSQL("cand.owner_id") + `) >= 1)`
}

// previousPairs is the SELECT of the `pairs` CTE as it was, looking only at the accounts of the test ($3: against every account of a
// used database it takes minutes, which is what specs/115 fixes): id and time name the columns of `cand`, extra the conditions of each source.
func previousPairs(cand, join, id, at, extra string) string {
	return `WITH cand AS (` + cand + `)
		SELECT cand.` + id + `, a.id
		FROM cand
		JOIN accounts a ON ` + join + `
		WHERE EXISTS (
			SELECT 1 FROM reminder_devices rd
			WHERE rd.account_id = a.id AND rd.active AND rd.activated_at <= cand.` + at + `
		)
		  AND a.id = ANY($3)
		  AND NOT ` + deletionstate.PendingAccountSQL("a.id") + `
		  AND ` + childhidden.NotHiddenChildSQL("cand.child_id") + `
		  ` + extra + `
		ORDER BY cand.` + at + `, a.id
		LIMIT 500`
}

type pair struct{ item, account uuid.UUID }

func queryPairs(t *testing.T, pool *pgxpool.Pool, sql string, now time.Time, accounts []uuid.UUID) []pair {
	t.Helper()
	rows, err := pool.Query(context.Background(), sql, now, window.Seconds(), accounts)
	require.NoError(t, err)
	defer rows.Close()
	var out []pair
	for rows.Next() {
		var p pair
		require.NoError(t, rows.Scan(&p.item, &p.account))
		out = append(out, p)
	}
	require.NoError(t, rows.Err())
	return out
}

func pairsOf(due []reminder.DueDose) []pair {
	out := make([]pair, 0, len(due))
	for _, d := range due {
		out = append(out, pair{item: d.DoseID, account: d.AccountID})
	}
	return out
}

func insertID(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), sql+" RETURNING id", args...).Scan(&id))
	return id
}

func join(t *testing.T, pool *pgxpool.Pool, familyID, accountID uuid.UUID, role string) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `
		INSERT INTO family_members (family_account_id, account_id, role, invited_by_account_id) VALUES ($1, $2, $3, $1)`, familyID, accountID, role)
	require.NoError(t, err)
}

// ownAppointment inserts a scheduled appointment of the account itself, with a notice that is due; consultationID may be nil.
func ownAppointment(t *testing.T, pool *pgxpool.Pool, now time.Time, accountID uuid.UUID, consultationID *uuid.UUID) uuid.UUID {
	t.Helper()
	id := insertID(t, pool, `
		INSERT INTO consultation_appointments (consultation_id, account_id, starts_at, utc_offset_minutes, doctor_name, status, created_by_account_id)
		VALUES ($1, $2, $3, 0, 'Dr. Paz', 'scheduled', $2)`, consultationID, accountID, now.Add(2*time.Hour))
	return notice(t, pool, id, now.Add(-2*time.Minute), now.Add(-time.Hour), 120)
}

func TestClaims_ReachExactlyThePeopleOfThePreviousQueries(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	ctx := context.Background()
	now := uniqueNow()
	device := func(f family) { ready(t, f, repo, now) }

	// A family with everybody: Tutor, Caregiver, the child's own account, the sibling's, people who left, were removed, are
	// being deleted, have no device or turned it on late, and one who muted the routine and the appointment.
	owner := newFamily(t, pool, nil)
	sibling := owner
	sibling.childID = insertID(t, pool, `INSERT INTO children (account_id, first_name, last_name, birth_date) VALUES ($1, 'Sofía', 'Gómez', '2019-01-01')`, owner.accountID)
	tutor := owner.addMember(t, pool, "tutor", "active", nil)
	caregiver := owner.addMember(t, pool, "caregiver", "active", nil)
	kid := owner.addMember(t, pool, "child", "active", nil)
	otherKid := sibling.addMember(t, pool, "child", "active", nil)
	left := owner.addMember(t, pool, "tutor", "left", nil)
	removed := owner.addMember(t, pool, "caregiver", "removed", nil)
	deleting := owner.addMember(t, pool, "caregiver", "active", nil)
	owner.addMember(t, pool, "caregiver", "active", nil) // no device
	late := owner.addMember(t, pool, "caregiver", "active", nil)
	muted := owner.addMember(t, pool, "caregiver", "active", nil)
	stranger := newFamily(t, pool, nil)
	for _, p := range []family{owner, tutor, caregiver, kid, otherKid, left, removed, deleting, muted, stranger} {
		device(p)
	}
	activatedAt(t, pool, late.device(t, repo, uniqueEndpoint()).ID, now)
	_, err := pool.Exec(ctx, `INSERT INTO account_deletions (account_id, requested_at, scheduled_for) VALUES ($1, $2::timestamptz, $2::timestamptz + interval '30 days')`,
		deleting.accountID, now)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM account_deletions WHERE account_id = $1`, deleting.accountID)
	})

	// A family whose owner hid her child (she is a Tutor elsewhere): no account is reminded of it, not even her Tutor.
	hider := newFamily(t, pool, nil)
	hiderTutor := hider.addMember(t, pool, "tutor", "active", nil)
	join(t, pool, stranger.accountID, hider.accountID, "tutor")
	device(hider)
	device(hiderTutor)
	hideChild(t, hider, true)

	// The owner's own consultation, shared: the Tutor asked (allowed), the Caregiver, a stranger and someone who left asked
	// (not allowed), the owner asked too (she is reminded once). The owner of a family the person belongs to may see it.
	boss := newFamily(t, pool, nil)
	join(t, pool, boss.accountID, owner.accountID, "caregiver")
	device(boss)
	shareOwn(t, pool, owner.accountID, true)
	ownConsultation, ownDose := owner.ownDose(t, pool, now.Add(-5*time.Minute))
	for _, p := range []family{owner, tutor, caregiver, stranger, left, deleting, boss} {
		optIn(t, pool, ownConsultation, p.accountID)
	}
	_, unasked := owner.ownDose(t, pool, now.Add(-4*time.Minute))
	// Having asked only counts for the person's own: on a child's consultation it reaches nobody (the owner of another family
	// that the person belongs to would pass the permission of the own consultations, which are shared).
	// A person who does not share: nobody else, even if they asked.
	private := newFamily(t, pool, nil)
	privateTutor := private.addMember(t, pool, "tutor", "active", nil)
	device(private)
	device(privateTutor)
	privateConsultation, privateDose := private.ownDose(t, pool, now.Add(-3*time.Minute))
	optIn(t, pool, privateConsultation, privateTutor.accountID)

	// Doses, routines and appointments of each child and of the person.
	childDose := owner.dose(t, pool, now.Add(-5*time.Minute), false)
	hider.dose(t, pool, now.Add(-5*time.Minute), false)
	childRoutine := owner.routine(t, pool, "active")
	childSupplement := supplementDose(t, pool, childRoutine, now.Add(-5*time.Minute), false)
	supplementDose(t, pool, hider.routine(t, pool, "active"), now.Add(-5*time.Minute), false)
	ownSupplement := supplementDose(t, pool, owner.personalRoutine(t, pool), now.Add(-5*time.Minute), false)
	mute(t, pool, childRoutine, muted.accountID)

	appointment := owner.appointment(t, pool, now, 2*time.Hour, "scheduled")
	childNotice := notice(t, pool, appointment, now.Add(-2*time.Minute), now.Add(-time.Hour), 122)
	var childConsultation, appointmentConsultation uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `SELECT consultation_id FROM medications WHERE id = $1`, owner.medicationID).Scan(&childConsultation))
	require.NoError(t, pool.QueryRow(ctx, `SELECT consultation_id FROM consultation_appointments WHERE id = $1`, appointment).Scan(&appointmentConsultation))
	optIn(t, pool, childConsultation, boss.accountID)
	optIn(t, pool, appointmentConsultation, boss.accountID)
	muteAppointment(t, pool, appointment, muted.accountID)
	notice(t, pool, hider.appointment(t, pool, now, 2*time.Hour, "scheduled"), now.Add(-2*time.Minute), now.Add(-time.Hour), 122)
	ownNotice := ownAppointment(t, pool, now, owner.accountID, &ownConsultation)
	looseNotice := ownAppointment(t, pool, now, owner.accountID, nil)

	expect := func(item uuid.UUID, people ...family) []pair {
		var out []pair
		for _, p := range people {
			out = append(out, pair{item: item, account: p.accountID})
		}
		return out
	}
	cat := func(lists ...[]pair) []pair {
		var out []pair
		for _, l := range lists {
			out = append(out, l...)
		}
		return out
	}
	everybody := []family{owner, tutor, caregiver, kid, muted}

	var accounts []uuid.UUID
	for _, p := range []family{owner, tutor, caregiver, kid, otherKid, left, removed, deleting, late, muted, stranger, hider, hiderTutor, boss, private, privateTutor} {
		accounts = append(accounts, p.accountID)
	}

	cases := []struct {
		name     string
		previous string
		claim    func(context.Context, time.Time, time.Duration) ([]reminder.DueDose, error)
		want     []pair
	}{
		{
			name: "medications",
			previous: previousPairs(reminder.MedicationCandidates, previousOwnJoin(), "id", "scheduled_at",
				`AND NOT EXISTS (SELECT 1 FROM dose_reminders dr WHERE dr.dose_id = cand.id AND dr.account_id = a.id)`),
			claim: repo.ClaimDueDoses,
			want: cat(expect(childDose, everybody...),
				expect(ownDose, owner, tutor, boss), expect(unasked, owner), expect(privateDose, private)),
		},
		{
			name: "supplements",
			previous: previousPairs(reminder.SupplementCandidates, previousFamilyJoin, "id", "scheduled_at",
				`AND NOT EXISTS (SELECT 1 FROM supplement_muted sm WHERE sm.routine_id = cand.routine_id AND sm.account_id = a.id)
				 AND NOT EXISTS (SELECT 1 FROM supplement_dose_reminders dr WHERE dr.dose_id = cand.id AND dr.account_id = a.id)`),
			claim: repo.ClaimDueSupplementDoses,
			want: cat(expect(childSupplement, owner, tutor, caregiver, kid),
				expect(ownSupplement, owner)),
		},
		{
			name: "appointments",
			previous: previousPairs(reminder.AppointmentCandidates, previousOwnJoin(), "notice_id", "fire_at",
				`AND NOT EXISTS (SELECT 1 FROM appointment_muted am WHERE am.appointment_id = cand.appointment_id AND am.account_id = a.id)
				 AND NOT EXISTS (SELECT 1 FROM appointment_notice_reminders nr WHERE nr.notice_id = cand.notice_id AND nr.account_id = a.id)`),
			claim: repo.ClaimDueAppointmentNotices,
			want: cat(expect(childNotice, owner, tutor, caregiver, kid),
				expect(ownNotice, owner, tutor, boss), expect(looseNotice, owner)),
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			previous := queryPairs(t, pool, c.previous, now, accounts)
			due, err := c.claim(ctx, now, window)
			require.NoError(t, err)
			require.ElementsMatch(t, previous, pairsOf(due), "previous and current queries")
			require.ElementsMatch(t, c.want, pairsOf(due))
		})
	}
}
