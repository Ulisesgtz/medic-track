package appointment

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

const planPaid = "paid"

// Repository runs the appointments' SQL.
type Repository struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

// NewRepository creates a Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool, now: time.Now}
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// planOfAppointmentSQL is the plan an appointment is decided by: the owner account's for a child's, and for a person's own
// (specs/058, no child) the plan of their own things (supplement.PersonalPlanSQL: their account or a family that pays).
const planOfAppointmentSQL = `CASE WHEN ap.child_id IS NULL
	THEN CASE WHEN (SELECT ` + supplement.PersonalPlanSQL + ` FROM accounts a WHERE a.id = ap.account_id) THEN 'paid' ELSE 'free' END
	ELSE owner.plan::text END`

// validDoctorColumn is the appointment's directory doctor when its link is valid (specs/099), NULL otherwise.
var validDoctorColumn = `CASE WHEN ` + doctors.ValidLinkSQL("ap") + ` THEN ap.doctor_id END`

var appointmentSelect = `
	SELECT ap.id, COALESCE(ap.consultation_id, '00000000-0000-0000-0000-000000000000'::uuid),
	       COALESCE(ap.child_id, '00000000-0000-0000-0000-000000000000'::uuid), ap.account_id,
	       COALESCE(NULLIF(ap.doctor_name, ''), co.doctor_name, ''), COALESCE(co.consult_date::text, ''), ap.starts_at,
	       ap.utc_offset_minutes, ap.note, ap.location, ap.location_url, ap.status, COALESCE(sb.first_name, ''), ap.status_at,
	       COALESCE(cb.first_name, ''), ` + planOfAppointmentSQL + `, ` + validDoctorColumn + `
	FROM consultation_appointments ap
	LEFT JOIN consultations co ON co.id = ap.consultation_id
	LEFT JOIN accounts cb ON cb.id = ap.created_by_account_id
	JOIN accounts owner ON owner.id = ap.account_id
	LEFT JOIN accounts sb ON sb.id = ap.status_by_account_id`

func scanAppointment(row pgx.Row) (Appointment, error) {
	var a Appointment
	var offset int16
	var status, plan string
	err := row.Scan(&a.ID, &a.ConsultationID, &a.ChildID, &a.AccountID, &a.DoctorName, &a.ConsultDate, &a.StartsAt, &offset,
		&a.Note, &a.Location, &a.LocationURL, &status, &a.StatusBy, &a.StatusAt, &a.CreatedBy, &plan, &a.DoctorID)
	a.UtcOffsetMinutes, a.Status, a.PaidPlan = int(offset), Status(status), plan == planPaid
	return a, err
}

// ConsultDate returns the date of a consultation ("YYYY-MM-DD") and its child: what the appointment's date is checked against.
func (r *Repository) ConsultDate(ctx context.Context, consultationID uuid.UUID) (string, uuid.UUID, error) {
	var date string
	var child uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT consult_date::text, COALESCE(child_id, '00000000-0000-0000-0000-000000000000'::uuid) FROM consultations WHERE id = $1`,
		consultationID).Scan(&date, &child)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", uuid.Nil, ErrConsultationNotFound
	}
	if err != nil {
		return "", uuid.Nil, fmt.Errorf("reading the consultation: %w", err)
	}
	return date, child, nil
}

// Create saves the appointment and its notices in one transaction. It locks the owner's account row first (so two requests of
// one account are checked one after the other), then asks the paid plan (*PlanLimitError) and that the consultation has no
// scheduled appointment yet (ErrExists). A notice whose instant already passed is saved (and shown as passed) but never fires:
// the claim needs `fire_at > created_at`.
func (r *Repository) Create(ctx context.Context, consultationID uuid.UUID, n Normalized, createdBy uuid.UUID) (uuid.UUID, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var accountID uuid.UUID
	var childID *uuid.UUID
	var paid bool
	// A person's own consultation (no child, specs/058) is decided by the plan of their own things.
	err = tx.QueryRow(ctx, `
		SELECT a.id, CASE WHEN co.child_id IS NULL THEN `+supplement.PersonalPlanSQL+` ELSE a.plan = 'paid' END, co.child_id
		FROM consultations co JOIN accounts a ON a.id = co.account_id
		WHERE co.id = $1
		FOR NO KEY UPDATE OF a`, consultationID).Scan(&accountID, &paid, &childID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrConsultationNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("reading the account's plan: %w", err)
	}
	if !paid {
		return uuid.Nil, &PlanLimitError{Reason: PlanLimitAppointments}
	}
	var scheduled bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM consultation_appointments WHERE consultation_id = $1 AND status = 'scheduled')`, consultationID).Scan(&scheduled); err != nil {
		return uuid.Nil, fmt.Errorf("looking for a scheduled appointment: %w", err)
	}
	if scheduled {
		return uuid.Nil, ErrExists
	}

	return r.insertAndCommit(ctx, tx, &consultationID, childID, accountID, n, createdBy)
}

// CreateForChild saves an appointment of a child that has no consultation (specs/043): the same paid-plan rule under the same
// lock, and no «one scheduled per consultation» rule (there is no consultation). ErrChildNotFound if the child doesn't exist.
func (r *Repository) CreateForChild(ctx context.Context, childID uuid.UUID, n Normalized, createdBy uuid.UUID) (uuid.UUID, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var accountID uuid.UUID
	var plan string
	err = tx.QueryRow(ctx, `
		SELECT a.id, a.plan::text FROM children ch JOIN accounts a ON a.id = ch.account_id
		WHERE ch.id = $1
		FOR NO KEY UPDATE OF a`, childID).Scan(&accountID, &plan)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrChildNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("reading the account's plan: %w", err)
	}
	if plan != planPaid {
		return uuid.Nil, &PlanLimitError{Reason: PlanLimitAppointments}
	}
	return r.insertAndCommit(ctx, tx, nil, &childID, accountID, n, createdBy)
}

// CreateOwn saves an appointment of a person, with no consultation (specs/058): their account's row is locked and the plan is
// that of their own things. ErrAccountNotFound if the account doesn't exist.
func (r *Repository) CreateOwn(ctx context.Context, accountID uuid.UUID, n Normalized, createdBy uuid.UUID) (uuid.UUID, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var paid bool
	err = tx.QueryRow(ctx, `SELECT `+supplement.PersonalPlanSQL+` FROM accounts a WHERE a.id = $1 FOR NO KEY UPDATE OF a`, accountID).Scan(&paid)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrAccountNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("reading the person's plan: %w", err)
	}
	if !paid {
		return uuid.Nil, &PlanLimitError{Reason: PlanLimitAppointments}
	}
	return r.insertAndCommit(ctx, tx, nil, nil, accountID, n, createdBy)
}

// insertAndCommit writes the appointment and its notices and commits; `consultationID` is nil for one with no consultation and
// `childID` for a person's own (specs/058).
func (r *Repository) insertAndCommit(ctx context.Context, tx pgx.Tx, consultationID, childID *uuid.UUID, accountID uuid.UUID, n Normalized, createdBy uuid.UUID) (uuid.UUID, error) {
	now := r.now()
	doctorID, err := doctors.ValidOrNil(ctx, tx, n.DoctorID.ID, accountID)
	if err != nil {
		return uuid.Nil, err
	}
	var id uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO consultation_appointments
			(consultation_id, child_id, account_id, starts_at, utc_offset_minutes, note, doctor_name, doctor_id, location, location_url,
			 created_by_account_id, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
		RETURNING id`, consultationID, childID, accountID, n.StartsAt, n.UtcOffsetMinutes, n.Note, n.Doctor, doctorID, n.Location, n.LocationURL, createdBy, now).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("inserting appointment: %w", err)
	}
	for i, notice := range n.Notices {
		if err := insertNotice(ctx, tx, id, notice, n.FireAts[i], now); err != nil {
			return uuid.Nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("committing appointment: %w", err)
	}
	return id, nil
}

func insertNotice(ctx context.Context, q querier, appointmentID uuid.UUID, n NoticeInput, fireAt, createdAt time.Time) error {
	_, err := q.Exec(ctx, `
		INSERT INTO appointment_notices (appointment_id, kind, lead_minutes, days_before, at_time, fire_at, created_at)
		VALUES ($1, $2, $3, $4, $5::text::time, $6, $7)`,
		appointmentID, string(n.Kind), n.LeadMinutes, n.DaysBefore, n.AtTime, fireAt, createdAt)
	if err != nil {
		return fmt.Errorf("inserting notice: %w", err)
	}
	return nil
}

// loadNotices fills the notices and the doctors of the given appointments.
func (r *Repository) loadNotices(ctx context.Context, list []Appointment) error {
	if len(list) == 0 {
		return nil
	}
	if err := attachDoctors(ctx, r.pool, list); err != nil {
		return err
	}
	ids := make([]uuid.UUID, 0, len(list))
	index := map[uuid.UUID]int{}
	for i, a := range list {
		ids = append(ids, a.ID)
		index[a.ID] = i
	}
	rows, err := r.pool.Query(ctx, `
		SELECT appointment_id, id, kind, COALESCE(lead_minutes, 0), COALESCE(days_before, 0), COALESCE(to_char(at_time, 'HH24:MI'), ''), fire_at, created_at
		FROM appointment_notices WHERE appointment_id = ANY($1) ORDER BY fire_at, id`, ids)
	if err != nil {
		return fmt.Errorf("listing notices: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var apID uuid.UUID
		var n Notice
		var kind string
		var days int16
		if err := rows.Scan(&apID, &n.ID, &kind, &n.LeadMinutes, &days, &n.AtTime, &n.FireAt, &n.CreatedAt); err != nil {
			return fmt.Errorf("scanning notice: %w", err)
		}
		n.Kind, n.DaysBefore = NoticeKind(kind), int(days)
		list[index[apID]].Notices = append(list[index[apID]].Notices, n)
	}
	return rows.Err()
}

// attachDoctors fills Doctor of every appointment that has a valid DoctorID, with one query for all of them.
func attachDoctors(ctx context.Context, q doctors.RowsQuerier, list []Appointment) error {
	ids := make([]uuid.UUID, 0, len(list))
	for i := range list {
		if list[i].DoctorID != nil {
			ids = append(ids, *list[i].DoctorID)
		}
	}
	refs, err := doctors.LoadRefs(ctx, q, ids)
	if err != nil {
		return err
	}
	for i := range list {
		if list[i].DoctorID == nil {
			continue
		}
		if ref, ok := refs[*list[i].DoctorID]; ok {
			list[i].Doctor = &ref
		}
	}
	return nil
}

// Get returns one appointment with its notices. ErrNotFound if there is none.
func (r *Repository) Get(ctx context.Context, id uuid.UUID) (*Appointment, error) {
	a, err := scanAppointment(r.pool.QueryRow(ctx, appointmentSelect+` WHERE ap.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading appointment: %w", err)
	}
	list := []Appointment{a}
	if err := r.loadNotices(ctx, list); err != nil {
		return nil, err
	}
	return &list[0], nil
}

// ForConsultation is the consultation's scheduled appointment (which may already read «Pasó sin marcar»), nil if it has none.
func (r *Repository) ForConsultation(ctx context.Context, consultationID uuid.UUID) (*Appointment, bool, error) {
	var paid bool
	err := r.pool.QueryRow(ctx, `
		SELECT CASE WHEN co.child_id IS NULL THEN `+supplement.PersonalPlanSQL+` ELSE a.plan = 'paid' END
		FROM consultations co JOIN accounts a ON a.id = co.account_id
		WHERE co.id = $1`, consultationID).Scan(&paid)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, ErrConsultationNotFound
	}
	if err != nil {
		return nil, false, fmt.Errorf("reading the account's plan: %w", err)
	}
	a, err := scanAppointment(r.pool.QueryRow(ctx, appointmentSelect+` WHERE ap.consultation_id = $1 AND ap.status = 'scheduled'`, consultationID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, paid, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("reading appointment: %w", err)
	}
	list := []Appointment{a}
	if err := r.loadNotices(ctx, list); err != nil {
		return nil, false, err
	}
	return &list[0], paid, nil
}

// ForChild returns the child's nearest scheduled appointment that has not passed (`next`) and the rest — done, canceled and
// «Pasó sin marcar» — most recent first (`history`). Scheduled ones further ahead are in their own consultation.
func (r *Repository) ForChild(ctx context.Context, childID uuid.UUID) (next *Appointment, history []Appointment, paid bool, err error) {
	var plan string
	err = r.pool.QueryRow(ctx, `SELECT a.plan::text FROM accounts a JOIN children ch ON ch.account_id = a.id WHERE ch.id = $1`, childID).Scan(&plan)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, false, ErrChildNotFound
	}
	if err != nil {
		return nil, nil, false, fmt.Errorf("reading the account's plan: %w", err)
	}
	next, history, err = r.split(ctx, `ap.child_id = $1`, childID)
	return next, history, plan == planPaid, err
}

// ForPerson is ForChild for a person's own appointments (specs/058: no child), with the plan of their own things.
// ErrAccountNotFound if the account doesn't exist.
func (r *Repository) ForPerson(ctx context.Context, accountID uuid.UUID) (next *Appointment, history []Appointment, paid bool, err error) {
	err = r.pool.QueryRow(ctx, `SELECT `+supplement.PersonalPlanSQL+` FROM accounts a WHERE a.id = $1`, accountID).Scan(&paid)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, false, ErrAccountNotFound
	}
	if err != nil {
		return nil, nil, false, fmt.Errorf("reading the person's plan: %w", err)
	}
	next, history, err = r.split(ctx, `ap.child_id IS NULL AND ap.account_id = $1`, accountID)
	return next, history, paid, err
}

// split reads the appointments that match `where` ($1 = arg) and splits them into the nearest scheduled one that has not
// passed and the rest, most recent first.
func (r *Repository) split(ctx context.Context, where string, arg uuid.UUID) (next *Appointment, history []Appointment, err error) {
	rows, err := r.pool.Query(ctx, appointmentSelect+` WHERE `+where+` ORDER BY ap.starts_at DESC, ap.id`, arg)
	if err != nil {
		return nil, nil, fmt.Errorf("listing appointments: %w", err)
	}
	defer rows.Close()
	var all []Appointment
	for rows.Next() {
		a, err := scanAppointment(rows)
		if err != nil {
			return nil, nil, fmt.Errorf("scanning appointment: %w", err)
		}
		all = append(all, a)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("listing appointments: %w", err)
	}
	if err := r.loadNotices(ctx, all); err != nil {
		return nil, nil, err
	}
	now := r.now()
	nextIdx := -1
	for i, a := range all {
		if DerivedStatus(a.Status, a.StartsAt, a.UtcOffsetMinutes, now) == StatusScheduled && (nextIdx < 0 || a.StartsAt.Before(all[nextIdx].StartsAt)) {
			nextIdx = i
		}
	}
	for i, a := range all {
		switch {
		case i == nextIdx:
			c := a
			next = &c
		case DerivedStatus(a.Status, a.StartsAt, a.UtcOffsetMinutes, now) != StatusScheduled:
			history = append(history, a)
		}
	}
	sort.SliceStable(history, func(i, j int) bool { return history[i].StartsAt.After(history[j].StartsAt) })
	return next, history, nil
}

// lock starts a transaction with the owner account's row and then the appointment's locked, in that order. The account is
// FOR NO KEY UPDATE: see supplement.lockRoutine.
func (r *Repository) lock(ctx context.Context, id uuid.UUID) (pgx.Tx, Appointment, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, Appointment{}, fmt.Errorf("starting transaction: %w", err)
	}
	fail := func(e error) (pgx.Tx, Appointment, error) {
		_ = tx.Rollback(ctx)
		return nil, Appointment{}, e
	}
	var owner uuid.UUID
	err = tx.QueryRow(ctx, `SELECT a.id FROM accounts a JOIN consultation_appointments ap ON ap.account_id = a.id WHERE ap.id = $1 FOR NO KEY UPDATE OF a`, id).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return fail(ErrNotFound)
	}
	if err != nil {
		return fail(fmt.Errorf("locking the owner account: %w", err))
	}
	a, err := scanAppointment(tx.QueryRow(ctx, appointmentSelect+` WHERE ap.id = $1 FOR UPDATE OF ap`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return fail(ErrNotFound)
	}
	if err != nil {
		return fail(fmt.Errorf("reading appointment: %w", err))
	}
	return tx, a, nil
}

// Update replaces the appointment's date, note and notices (the paid plan's: *PlanLimitError). Only a scheduled one can be edited
// (ErrClosed). Notices that are the same as before keep their row — what was already sent is not sent again — unless the date or
// the time moved, in which case all of them are made again. Nothing about the consultation changes.
func (r *Repository) Update(ctx context.Context, id uuid.UUID, n Normalized) error {
	tx, a, err := r.lock(ctx, id)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if a.Status != StatusScheduled {
		return ErrClosed
	}
	if !a.PaidPlan {
		return &PlanLimitError{Reason: PlanLimitAppointments}
	}
	now := r.now()
	moved := !a.StartsAt.Equal(n.StartsAt) || a.UtcOffsetMinutes != n.UtcOffsetMinutes
	if err := updateAppointmentRow(ctx, tx, id, a.AccountID, n, now); err != nil {
		return err
	}
	// A notice being sent right now finishes first: what it wrote is then deleted with its notice instead of breaking it.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM appointment_notices WHERE appointment_id = $1 ORDER BY fire_at, id FOR UPDATE`, id); err != nil {
		return fmt.Errorf("locking the notices: %w", err)
	}
	olds, err := listNotices(ctx, tx, id)
	if err != nil {
		return err
	}
	if err := syncNotices(ctx, tx, id, n, olds, moved, now); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing: %w", err)
	}
	return nil
}

// updateAppointmentRow writes the appointment's own fields.
func updateAppointmentRow(ctx context.Context, tx pgx.Tx, id, accountID uuid.UUID, n Normalized, now time.Time) error {
	// The doctor id: absent keeps what is saved, null removes it, an id sets it only if it is a valid link now (specs/099).
	doctorID, err := doctors.ValidOrNil(ctx, tx, n.DoctorID.ID, accountID)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE consultation_appointments
		SET starts_at = $2, utc_offset_minutes = $3, note = $4, doctor_name = $5, location = $6, location_url = $7, updated_at = $8,
		    doctor_id = CASE WHEN $9 THEN $10 ELSE doctor_id END
		WHERE id = $1`,
		id, n.StartsAt, n.UtcOffsetMinutes, n.Note, n.Doctor, n.Location, n.LocationURL, now, n.DoctorID.Set, doctorID); err != nil {
		return fmt.Errorf("updating appointment: %w", err)
	}
	return nil
}

// savedNotice is a notice the appointment has, by the key that tells equal notices apart.
type savedNotice struct {
	id  uuid.UUID
	key string
}

func listNotices(ctx context.Context, tx pgx.Tx, appointmentID uuid.UUID) ([]savedNotice, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, kind, COALESCE(lead_minutes, 0), COALESCE(days_before, 0), COALESCE(to_char(at_time, 'HH24:MI'), '')
		FROM appointment_notices WHERE appointment_id = $1`, appointmentID)
	if err != nil {
		return nil, fmt.Errorf("listing notices: %w", err)
	}
	defer rows.Close()
	var olds []savedNotice
	for rows.Next() {
		var o savedNotice
		var kind, at string
		var lead, days int
		if err := rows.Scan(&o.id, &kind, &lead, &days, &at); err != nil {
			return nil, fmt.Errorf("scanning notice: %w", err)
		}
		o.key = noticeKey(NoticeKind(kind), lead, days, at)
		olds = append(olds, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("listing notices: %w", err)
	}
	return olds, nil
}

// syncNotices keeps the notices that are the same (and their sent reminders) unless the appointment moved, adds the new ones and
// drops the ones no longer wanted.
func syncNotices(ctx context.Context, tx pgx.Tx, id uuid.UUID, n Normalized, olds []savedNotice, moved bool, now time.Time) error {
	keep := map[string]uuid.UUID{}
	if !moved {
		for _, o := range olds {
			keep[o.key] = o.id
		}
	}
	wanted := map[string]bool{}
	for i, notice := range n.Notices {
		key := noticeKey(notice.Kind, deref(notice.LeadMinutes), deref(notice.DaysBefore), derefS(notice.AtTime))
		wanted[key] = true
		if _, ok := keep[key]; ok {
			continue
		}
		if err := insertNotice(ctx, tx, id, notice, n.FireAts[i], now); err != nil {
			return err
		}
	}
	for _, o := range olds {
		if _, kept := keep[o.key]; kept && wanted[o.key] {
			continue
		}
		if _, err := tx.Exec(ctx, `DELETE FROM appointment_notice_reminders WHERE notice_id = $1`, o.id); err != nil {
			return fmt.Errorf("dropping notice reminders: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM appointment_notices WHERE id = $1`, o.id); err != nil {
			return fmt.Errorf("dropping notice: %w", err)
		}
	}
	return nil
}

func noticeKey(kind NoticeKind, lead, days int, at string) string {
	return fmt.Sprintf("%s/%d/%d/%s", kind, lead, days, at)
}

// SetStatus marks an appointment done or canceled, or takes «done» back to scheduled. Who and when are kept. Never needs the
// plan. A canceled appointment is final (ErrClosed): another one is made for another date.
func (r *Repository) SetStatus(ctx context.Context, id uuid.UUID, to Status, actor uuid.UUID) error {
	tx, a, err := r.lock(ctx, id)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	now := r.now()
	switch {
	case (to == StatusDone || to == StatusCanceled) && a.Status == StatusScheduled:
		if _, err := tx.Exec(ctx, `UPDATE consultation_appointments SET status = $2, status_by_account_id = $3, status_at = $4, updated_at = $4 WHERE id = $1`,
			id, string(to), actor, now); err != nil {
			return fmt.Errorf("marking appointment: %w", err)
		}
	case to == StatusScheduled && a.Status == StatusDone:
		// One scheduled per consultation; an appointment with no consultation has no such rule.
		if a.ConsultationID != uuid.Nil {
			var other bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM consultation_appointments WHERE consultation_id = $1 AND status = 'scheduled')`, a.ConsultationID).Scan(&other); err != nil {
				return fmt.Errorf("looking for a scheduled appointment: %w", err)
			}
			if other {
				return ErrExists
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE consultation_appointments SET status = 'scheduled', status_by_account_id = NULL, status_at = NULL, updated_at = $2 WHERE id = $1`, id, now); err != nil {
			return fmt.Errorf("undoing the mark: %w", err)
		}
	default:
		return ErrClosed
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing: %w", err)
	}
	return nil
}

// SetMuted turns the reminders of this appointment off (muted) or on for ONE person. Only a scheduled appointment has any.
func (r *Repository) SetMuted(ctx context.Context, id, accountID uuid.UUID, muted bool) error {
	var status string
	err := r.pool.QueryRow(ctx, `SELECT status FROM consultation_appointments WHERE id = $1`, id).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("reading appointment: %w", err)
	}
	if Status(status) != StatusScheduled {
		return ErrNotScheduled
	}
	if muted {
		_, err = r.pool.Exec(ctx, `INSERT INTO appointment_muted (appointment_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, id, accountID)
	} else {
		_, err = r.pool.Exec(ctx, `DELETE FROM appointment_muted WHERE appointment_id = $1 AND account_id = $2`, id, accountID)
	}
	if err != nil {
		return fmt.Errorf("saving the reminder choice: %w", err)
	}
	return nil
}

// MutedAmong returns which of the appointments the person turned their reminders off for.
func (r *Repository) MutedAmong(ctx context.Context, accountID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	out := map[uuid.UUID]bool{}
	if len(ids) == 0 || accountID == uuid.Nil {
		return out, nil
	}
	rows, err := r.pool.Query(ctx, `SELECT appointment_id FROM appointment_muted WHERE account_id = $1 AND appointment_id = ANY($2)`, accountID, ids)
	if err != nil {
		return nil, fmt.Errorf("reading the reminder choices: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scanning the reminder choice: %w", err)
		}
		out[id] = true
	}
	return out, rows.Err()
}
