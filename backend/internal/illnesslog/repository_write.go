package illnesslog

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

// lockEntry locks one entry of the subject for the rest of the transaction and says who wrote it and which version is saved. An
// entry that doesn't exist or belongs to another subject is ErrNotFound (the same answer as a mistyped id).
func lockEntry(ctx context.Context, tx pgx.Tx, s Subject, id uuid.UUID) (author *uuid.UUID, version int, err error) {
	where, arg := subjectWhere(s, 2)
	err = tx.QueryRow(ctx, `SELECT e.created_by_account_id, e.version FROM illness_log_entries e WHERE e.id = $1 AND `+where+` FOR UPDATE OF e`,
		id, arg).Scan(&author, &version)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("locking the entry: %w", err)
	}
	return author, version, nil
}

// mayChange is the rule of who corrects or deletes: who can do everything, or whoever wrote the entry (the same rule as taking
// back a dose mark). It is decided in the transaction with the entry locked, never from what the screen showed.
func mayChange(a Actor, author *uuid.UUID) bool {
	return a.Full || (author != nil && a.AccountID != uuid.Nil && *author == a.AccountID)
}

// sameEntry is whether what was sent is what is already saved: then correcting changes nothing and leaves no mark.
func sameEntry(old *Entry, c Cleaned) bool {
	return sameCore(old, c) && sameConsultation(old.Consultation, c.ConsultationID) && sameSymptoms(old.Symptoms, c.SymptomCodes)
}

func sameCore(old *Entry, c Cleaned) bool {
	return old.RecordedAt.Truncate(time.Microsecond).Equal(c.RecordedAt.Truncate(time.Microsecond)) &&
		old.UTCOffsetMinutes == c.UTCOffsetMinutes &&
		equalPtr(old.TemperatureTenths, c.TemperatureTenths) && equalPtr(old.MeasureSite, c.MeasureSite) && equalPtr(old.Note, c.Note)
}

func sameConsultation(old *ConsultationRef, id *uuid.UUID) bool {
	if old == nil || id == nil {
		return old == nil && id == nil
	}
	return old.ID == *id
}

func sameSymptoms(old []Symptom, codes []string) bool {
	if len(old) != len(codes) {
		return false
	}
	have := map[string]bool{}
	for _, s := range old {
		have[s.Code] = true
	}
	for _, code := range codes {
		if !have[code] {
			return false
		}
	}
	return true
}

func equalPtr[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func symptomCodesOf(e *Entry) []string {
	codes := make([]string, 0, len(e.Symptoms))
	for _, s := range e.Symptoms {
		codes = append(codes, s.Code)
	}
	return codes
}

// Update replaces an entry in one transaction with the subject's row and the entry locked. Who may (Full, or the author) and the
// version are decided there; the date against the birth, the consultation and the symptoms are checked as in Create (a symptom
// the entry already has is kept even if it was retired from the catalog). Only if something changed the version goes up and the
// correction is stamped: saving the same thing leaves no mark.
func (r *Repository) Update(ctx context.Context, s Subject, actor Actor, id uuid.UUID, expectedVersion int, c Cleaned) (*Entry, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	old, err := guardUpdate(ctx, tx, s, actor, id, expectedVersion, c)
	if err != nil {
		return nil, err
	}
	if sameEntry(old, c) {
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("committing: %w", err)
		}
		return old, nil
	}
	if _, err := tx.Exec(ctx, `
		UPDATE illness_log_entries
		SET recorded_at = $2, utc_offset_minutes = $3, temperature_tenths = $4, measure_site = $5, note = $6, consultation_id = $7,
		    corrected_by_account_id = $8, corrected_at = now(), version = version + 1
		WHERE id = $1`, id, c.RecordedAt, c.UTCOffsetMinutes, c.TemperatureTenths, c.MeasureSite, c.Note, c.ConsultationID, actor.AccountID); err != nil {
		return nil, fmt.Errorf("correcting the entry: %w", err)
	}
	if err := replaceSymptoms(ctx, tx, id, c.SymptomCodes, symptomCodesOf(old)); err != nil {
		return nil, err
	}
	e, err := readEntry(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the correction: %w", err)
	}
	return e, nil
}

// guardUpdate locks the subject and the entry and decides whether this actor may correct it with this version and these values;
// it returns the entry as it is saved.
func guardUpdate(ctx context.Context, tx pgx.Tx, s Subject, actor Actor, id uuid.UUID, expectedVersion int, c Cleaned) (*Entry, error) {
	accountID, birth, err := lockSubject(ctx, tx, s)
	if err != nil {
		return nil, err
	}
	author, version, err := lockEntry(ctx, tx, s, id)
	if err != nil {
		return nil, err
	}
	if !mayChange(actor, author) {
		return nil, ErrForbidden
	}
	if version != expectedVersion {
		return nil, &ConflictError{CurrentVersion: version}
	}
	if err := checkBirth(c, birth); err != nil {
		return nil, err
	}
	if err := checkConsultation(ctx, tx, s, accountID, c.ConsultationID); err != nil {
		return nil, err
	}
	return readEntry(ctx, tx, id)
}

// replaceSymptoms swaps the entry's symptoms for the new ones; one the entry already had (kept) is accepted even if it was retired.
func replaceSymptoms(ctx context.Context, tx pgx.Tx, id uuid.UUID, codes, kept []string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM illness_log_symptoms WHERE entry_id = $1`, id); err != nil {
		return fmt.Errorf("replacing the symptoms: %w", err)
	}
	if len(codes) == 0 {
		return nil
	}
	tag, err := tx.Exec(ctx, `
		INSERT INTO illness_log_symptoms (entry_id, symptom_code)
		SELECT $1, s.code FROM symptoms s WHERE s.code = ANY($2) AND (s.active OR s.code = ANY($3))`, id, codes, kept)
	if err != nil {
		return fmt.Errorf("writing the symptoms: %w", err)
	}
	if int(tag.RowsAffected()) != len(codes) {
		return badSymptoms
	}
	return nil
}

// Delete removes an entry for real (its symptoms go with it). Who may and the version are decided with the entry locked.
func (r *Repository) Delete(ctx context.Context, s Subject, actor Actor, id uuid.UUID, expectedVersion int) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	author, version, err := lockEntry(ctx, tx, s, id)
	if err != nil {
		return err
	}
	if !mayChange(actor, author) {
		return ErrForbidden
	}
	if version != expectedVersion {
		return &ConflictError{CurrentVersion: version}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM illness_log_entries WHERE id = $1`, id); err != nil {
		return fmt.Errorf("deleting the entry: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the deletion: %w", err)
	}
	return nil
}

// Paid is whether the subject's plan is the paid one: a child's is the plan of the owner account; a person's is the plan of their
// own things (their own account, or the family they belong to, as for their own consultations).
func (r *Repository) Paid(ctx context.Context, s Subject) (bool, error) {
	var paid bool
	var err error
	if s.IsChild() {
		err = r.pool.QueryRow(ctx, `SELECT a.plan = 'paid' FROM children c JOIN accounts a ON a.id = c.account_id WHERE c.id = $1`, *s.ChildID).Scan(&paid)
	} else {
		err = r.pool.QueryRow(ctx, `SELECT `+supplement.PersonalPlanSQL+` FROM accounts a WHERE a.id = $1`, s.AccountID).Scan(&paid)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrSubjectNotFound
	}
	if err != nil {
		return false, fmt.Errorf("reading the plan: %w", err)
	}
	return paid, nil
}

// ChartPoints are the temperatures of the subject inside the period (a nil bound is open) in the order of time, and the instants
// of the first and the last temperature the subject has at all (to know whether there are earlier or later periods).
func (r *Repository) ChartPoints(ctx context.Context, s Subject, q ChartQuery) (Chart, error) {
	where, arg := subjectWhere(s, 1)
	var out Chart
	if err := r.pool.QueryRow(ctx, `SELECT min(e.recorded_at), max(e.recorded_at) FROM illness_log_entries e WHERE `+where+` AND e.temperature_tenths IS NOT NULL`,
		arg).Scan(&out.First, &out.Last); err != nil {
		return Chart{}, fmt.Errorf("reading the first and last temperature: %w", err)
	}
	args := []any{arg}
	filter := where + ` AND e.temperature_tenths IS NOT NULL`
	if q.From != nil {
		args = append(args, *q.From)
		filter += fmt.Sprintf(" AND e.recorded_at >= $%d", len(args))
	}
	if q.To != nil {
		args = append(args, *q.To)
		filter += fmt.Sprintf(" AND e.recorded_at <= $%d", len(args))
	}
	rows, err := r.pool.Query(ctx, `SELECT e.id, e.recorded_at, e.utc_offset_minutes, e.temperature_tenths, e.measure_site
		FROM illness_log_entries e WHERE `+filter+` ORDER BY e.recorded_at, e.id`, args...)
	if err != nil {
		return Chart{}, fmt.Errorf("reading the temperatures: %w", err)
	}
	defer rows.Close()
	out.Points = []ChartPoint{}
	for rows.Next() {
		var p ChartPoint
		if err := rows.Scan(&p.ID, &p.RecordedAt, &p.UTCOffsetMinutes, &p.TemperatureTenths, &p.MeasureSite); err != nil {
			return Chart{}, fmt.Errorf("scanning a temperature: %w", err)
		}
		out.Points = append(out.Points, p)
	}
	if err := rows.Err(); err != nil {
		return Chart{}, fmt.Errorf("reading the temperatures: %w", err)
	}
	return out, nil
}
