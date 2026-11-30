package reminder

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

// What a reminder's token lets its device do with ITS dose (specs/011 «Tomada», specs/085): read its state and mark it. Both go
// through resolveActionDose, so reading and marking can never disagree about who may.

// The two tables a dose can live in and the column that says who marked it, in each case a constant, never input.
const (
	medicationDoses = "doses"
	routineDoses    = "supplement_doses"
	byAccount       = "taken_by_account_id"
	byChildPhone    = "taken_by_child_device_id"
)

// actionDose is the dose a reminder's device may act on: the table it is in and who acts, the account of the device or the child's
// phone (exactly one of them is set).
type actionDose struct {
	table     string
	accountID uuid.UUID
	linkID    uuid.UUID
}

// author is the column of the mark and who it names.
func (a actionDose) author() (column string, id uuid.UUID) {
	if a.linkID != uuid.Nil {
		return byChildPhone, a.linkID
	}
	return byAccount, a.accountID
}

// resolveActionDose finds the dose of a reminder and who acts for its device, or ErrInvalidActionToken when the device is off or
// unknown, the dose doesn't exist or the access is gone (one error on purpose: a caller learns nothing about which). The person
// must still see and mark the dose's child (specs/032); a child's phone only its own child's (specs/047); a person's own
// consultation or routine (specs/058, 033 part 3) only its owner's device, or a Tutor's while it is shared.
func (r *Repository) resolveActionDose(ctx context.Context, doseID, deviceID uuid.UUID) (actionDose, error) {
	if linkID, ok, err := r.childLinkOf(ctx, deviceID); err != nil {
		return actionDose{}, err
	} else if ok {
		return r.resolveChildPhoneDose(ctx, doseID, linkID)
	}
	return r.resolveAccountDose(ctx, doseID, deviceID)
}

// resolveAccountDose handles the device of an account: the dose of a child's consultation or routine, or a person's own.
func (r *Repository) resolveAccountDose(ctx context.Context, doseID, deviceID uuid.UUID) (actionDose, error) {
	accountID, childID, err := r.doseAndDevice(ctx, doseID, deviceID, `
		SELECT rd.account_id, ch.id
		FROM reminder_devices rd, doses d
		JOIN medications m ON m.id = d.medication_id
		JOIN consultations c ON c.id = m.consultation_id
		JOIN children ch ON ch.id = c.child_id
		WHERE d.id = $1 AND rd.id = $2 AND rd.active AND rd.account_id IS NOT NULL`)
	table := medicationDoses
	if errors.Is(err, pgx.ErrNoRows) {
		// A dose of a person's own consultation (specs/058) has no child: its own access rule.
		if a, found, err := r.resolveOwnConsultationDose(ctx, doseID, deviceID); found || err != nil {
			return a, err
		}
		table = routineDoses
		accountID, childID, err = r.doseAndDevice(ctx, doseID, deviceID, `
			SELECT rd.account_id, ch.id
			FROM reminder_devices rd, supplement_doses d
			JOIN supplement_routines sr ON sr.id = d.routine_id
			JOIN children ch ON ch.id = sr.child_id
			WHERE d.id = $1 AND rd.id = $2 AND rd.active AND rd.account_id IS NOT NULL`)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		// A person's own routine (specs/033, part 3) has no child: the device must be the owner's own.
		return r.resolveOwnRoutineDose(ctx, doseID, deviceID)
	}
	if err != nil {
		return actionDose{}, fmt.Errorf("finding the dose and the device: %w", err)
	}
	level, err := access.NewRepository(r.pool).OfAccountOnChild(ctx, accountID, childID)
	if err != nil {
		return actionDose{}, fmt.Errorf("checking access to the child: %w", err)
	}
	if !level.AtLeast(access.Mark) {
		return actionDose{}, ErrInvalidActionToken
	}
	return actionDose{table: table, accountID: accountID}, nil
}

func (r *Repository) doseAndDevice(ctx context.Context, doseID, deviceID uuid.UUID, query string) (accountID, childID uuid.UUID, err error) {
	err = r.pool.QueryRow(ctx, query, doseID, deviceID).Scan(&accountID, &childID)
	return accountID, childID, err
}

// resolveChildPhoneDose: the phone acts only while it is still linked and the dose is its own child's (a medication's or a routine's).
func (r *Repository) resolveChildPhoneDose(ctx context.Context, doseID, linkID uuid.UUID) (actionDose, error) {
	var table *string
	err := r.pool.QueryRow(ctx, `
		SELECT CASE
			WHEN EXISTS (SELECT 1 FROM doses d JOIN medications m ON m.id = d.medication_id JOIN consultations c ON c.id = m.consultation_id WHERE d.id = $1 AND c.child_id = l.child_id) THEN 'doses'
			WHEN EXISTS (SELECT 1 FROM supplement_doses d JOIN supplement_routines sr ON sr.id = d.routine_id WHERE d.id = $1 AND sr.child_id = l.child_id) THEN 'supplement_doses'
		END
		FROM child_device_links l WHERE l.id = $2 AND l.status = 'active'`, doseID, linkID).Scan(&table)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && table == nil) {
		return actionDose{}, ErrInvalidActionToken
	}
	if err != nil {
		return actionDose{}, fmt.Errorf("reading the child phone's dose: %w", err)
	}
	return actionDose{table: *table, linkID: linkID}, nil
}

// resolveOwnConsultationDose handles a dose of a person's own consultation (specs/058): found is false when the dose is not one of
// an own consultation (the caller goes on looking).
func (r *Repository) resolveOwnConsultationDose(ctx context.Context, doseID, deviceID uuid.UUID) (a actionDose, found bool, err error) {
	var accountID, consultationID uuid.UUID
	err = r.pool.QueryRow(ctx, `
		SELECT rd.account_id, c.id
		FROM reminder_devices rd, doses d
		JOIN medications m ON m.id = d.medication_id
		JOIN consultations c ON c.id = m.consultation_id AND c.child_id IS NULL
		WHERE d.id = $1 AND rd.id = $2 AND rd.active AND rd.account_id IS NOT NULL`, doseID, deviceID).Scan(&accountID, &consultationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return actionDose{}, false, nil
	}
	if err != nil {
		return actionDose{}, true, fmt.Errorf("finding the dose and the device: %w", err)
	}
	level, err := access.NewRepository(r.pool).OfAccountOnConsultation(ctx, accountID, consultationID)
	if err != nil {
		return actionDose{}, true, fmt.Errorf("checking access to the consultation: %w", err)
	}
	if !level.AtLeast(access.Mark) {
		return actionDose{}, true, ErrInvalidActionToken
	}
	return actionDose{table: medicationDoses, accountID: accountID}, true, nil
}

// resolveOwnRoutineDose handles a dose of a person's own routine (no child): only the device of the routine's owner acts.
func (r *Repository) resolveOwnRoutineDose(ctx context.Context, doseID, deviceID uuid.UUID) (actionDose, error) {
	var accountID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT rd.account_id
		FROM reminder_devices rd, supplement_doses d
		JOIN supplement_routines sr ON sr.id = d.routine_id AND sr.child_id IS NULL
		WHERE d.id = $1 AND rd.id = $2 AND rd.active AND rd.account_id = sr.account_id`, doseID, deviceID).Scan(&accountID)
	if errors.Is(err, pgx.ErrNoRows) {
		return actionDose{}, ErrInvalidActionToken
	}
	if err != nil {
		return actionDose{}, fmt.Errorf("finding the dose and the device: %w", err)
	}
	return actionDose{table: routineDoses, accountID: accountID}, nil
}

// DoseStateByAction reads the state of the dose of a reminder (specs/085), derived with `now` like the detail screens do
// (specs/013, 016), for the device that got it. ErrInvalidActionToken when the device can't act on it.
func (r *Repository) DoseStateByAction(ctx context.Context, doseID, deviceID uuid.UUID, now time.Time) (DoseState, error) {
	a, err := r.resolveActionDose(ctx, doseID, deviceID)
	if err != nil {
		return DoseState{}, err
	}
	return r.readDoseState(ctx, a, doseID, now)
}

// MarkTakenByAction marks a dose taken from a reminder («Tomada» / «Realizado», the button of the notification or the screen of
// specs/085), on behalf of the DEVICE that received it: that person (or the child's phone) is the author the others see («por
// Ana»). The first mark wins: a dose already marked is a success that changes nothing and the state says who marked it. A dose
// canceled by ending its treatment (specs/016) is ErrDoseNotMarkable; one «sin registrar» can be marked (specs/013). Returns the
// state after the mark.
func (r *Repository) MarkTakenByAction(ctx context.Context, doseID, deviceID uuid.UUID, now time.Time) (DoseState, error) {
	a, err := r.resolveActionDose(ctx, doseID, deviceID)
	if err != nil {
		return DoseState{}, err
	}
	state, err := r.readDoseState(ctx, a, doseID, now)
	if err != nil {
		return DoseState{}, err
	}
	if state.Status == string(consultation.DoseStatusCanceled) {
		return DoseState{}, ErrDoseNotMarkable
	}
	column, author := a.author()
	// table and column are constants of this file, never input.
	if _, err := r.pool.Exec(ctx, `
		UPDATE `+a.table+` SET taken = true, `+column+` = $2, taken_at = now()
		WHERE id = $1 AND NOT taken`, doseID, author); err != nil {
		return DoseState{}, fmt.Errorf("marking dose taken: %w", err)
	}
	return r.readDoseState(ctx, a, doseID, now)
}

// doseRow is what both tables give about a dose, before it becomes a DoseState.
type doseRow struct {
	scheduledAt time.Time
	taken       bool
	takenAt     *time.Time
	kind        string
	byName      *string
	byAccount   *uuid.UUID
	byPhone     *uuid.UUID
	status      func(now time.Time) string
}

// readDoseState reads the dose and derives its state.
func (r *Repository) readDoseState(ctx context.Context, a actionDose, doseID uuid.UUID, now time.Time) (DoseState, error) {
	row, err := r.readDoseRow(ctx, a.table, doseID)
	if err != nil {
		return DoseState{}, err
	}
	return stateOf(row, a, now), nil
}

// stateOf is the pure part: the dose as the device that got the reminder sees it.
func stateOf(row doseRow, a actionDose, now time.Time) DoseState {
	state := DoseState{Status: row.status(now), Kind: row.kind, ScheduledAt: row.scheduledAt.UTC()}
	if row.taken {
		state.TakenBy = row.takenBy()
		state.Mine = row.markedBy(a)
	}
	return state
}

// takenBy is who marked the dose and when; empty when the author is gone (an account that was deleted, specs/070).
func (row doseRow) takenBy() *TakenBy {
	takenBy := &TakenBy{}
	if row.byName != nil {
		takenBy.Name = *row.byName
	}
	if row.takenAt != nil {
		takenBy.At = row.takenAt.UTC()
	}
	return takenBy
}

// markedBy is whether the account (or the child's phone) that acts is the one that marked the dose.
func (row doseRow) markedBy(a actionDose) bool {
	if a.accountID != uuid.Nil && row.byAccount != nil {
		return *row.byAccount == a.accountID
	}
	return a.linkID != uuid.Nil && row.byPhone != nil && *row.byPhone == a.linkID
}

// Who marked a dose: the first name of the account, or of the child whose phone marked it.
const markAuthorJoins = `
		LEFT JOIN accounts au ON au.id = d.taken_by_account_id
		LEFT JOIN child_device_links pl ON pl.id = d.taken_by_child_device_id
		LEFT JOIN children pc ON pc.id = pl.child_id`

func (r *Repository) readDoseRow(ctx context.Context, table string, doseID uuid.UUID) (doseRow, error) {
	if table == medicationDoses {
		return r.readMedicationDose(ctx, doseID)
	}
	return r.readRoutineDose(ctx, doseID)
}

func (r *Repository) readMedicationDose(ctx context.Context, doseID uuid.UUID) (doseRow, error) {
	row := doseRow{kind: string(SourceMedication)}
	var frequency int
	var endedAt *time.Time
	err := r.pool.QueryRow(ctx, `
		SELECT d.scheduled_at, d.taken, d.taken_at, m.frequency_hours, m.ended_at,
		       COALESCE(au.first_name, pc.first_name), d.taken_by_account_id, d.taken_by_child_device_id
		FROM doses d JOIN medications m ON m.id = d.medication_id`+markAuthorJoins+`
		WHERE d.id = $1`, doseID).Scan(&row.scheduledAt, &row.taken, &row.takenAt, &frequency, &endedAt, &row.byName, &row.byAccount, &row.byPhone)
	if err != nil {
		return doseRow{}, fmt.Errorf("reading the dose: %w", err)
	}
	row.status = func(now time.Time) string {
		return string(consultation.StatusAt(row.scheduledAt, row.taken, frequency, endedAt, now))
	}
	return row, nil
}

func (r *Repository) readRoutineDose(ctx context.Context, doseID uuid.UUID) (doseRow, error) {
	row := doseRow{}
	var next *time.Time
	err := r.pool.QueryRow(ctx, `
		SELECT d.scheduled_at, d.taken, d.taken_at, sr.kind,
		       COALESCE(au.first_name, pc.first_name), d.taken_by_account_id, d.taken_by_child_device_id,
		       (SELECT min(n.scheduled_at) FROM supplement_doses n WHERE n.routine_id = d.routine_id AND n.scheduled_at > d.scheduled_at)
		FROM supplement_doses d JOIN supplement_routines sr ON sr.id = d.routine_id`+markAuthorJoins+`
		WHERE d.id = $1`, doseID).Scan(&row.scheduledAt, &row.taken, &row.takenAt, &row.kind, &row.byName, &row.byAccount, &row.byPhone, &next)
	if err != nil {
		return doseRow{}, fmt.Errorf("reading the routine's dose: %w", err)
	}
	row.status = func(now time.Time) string {
		return string(supplement.StatusAt(row.scheduledAt, row.taken, next, now))
	}
	return row, nil
}
