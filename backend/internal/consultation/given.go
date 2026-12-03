package consultation

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Registering when an as-needed medication was given (specs/095): the family writes each time, the app keeps it with who wrote
// it and never works out when the next one could be (Principio I). Every write locks the medication, so two people registering
// at once are both saved and the 500 ceiling can't be passed by a race.

const (
	// maxGivenPerMedication is the ceiling of registered doses of one medication (a guard against abuse, not a dosing rule).
	maxGivenPerMedication = MaxGivenPerMedication
	// maxGivenNoteRunes is the longest note of a registered dose (the database checks the same).
	maxGivenNoteRunes = 200
	// givenClockSlack is how far ahead of the server's clock a registered hour may be: phones' clocks drift a little.
	givenClockSlack = 2 * time.Minute
)

// GivenInput is what the family says about one registration: when it was given and an optional note.
type GivenInput struct {
	GivenAt time.Time
	// Note is the text as written; empty or only blanks means none.
	Note *string
	// UTCOffsetMinutes is the device's zone, to read the local date of GivenAt; nil uses the consultation's own zone.
	UTCOffsetMinutes *int
}

// cleanNote trims the note: empty becomes nil, and more than 200 characters is an error (the code, never the text).
func cleanNote(note *string) (*string, error) {
	if note == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*note)
	if trimmed == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(trimmed) > maxGivenNoteRunes {
		return nil, ValidationErrors{{Field: "note", Message: "too_long"}}
	}
	return &trimmed, nil
}

// medicationTarget is what a write needs to know about the medication it locks.
type medicationTarget struct {
	kind        string
	ended       bool
	recordOnly  bool
	consultDate time.Time
	offset      *int
}

// lockMedication locks the consultation and then the medication (the same order as Repository.Update, so an edit and a
// registration at once never wait for each other) and reads what the rules need. ErrMedicationNotFound if it isn't of that
// consultation.
func lockMedication(ctx context.Context, tx pgx.Tx, consultationID, medicationID uuid.UUID) (medicationTarget, error) {
	var t medicationTarget
	var locked int
	err := tx.QueryRow(ctx, `SELECT 1 FROM consultations WHERE id = $1 FOR UPDATE`, consultationID).Scan(&locked)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, ErrMedicationNotFound
	}
	if err != nil {
		return t, fmt.Errorf("locking the consultation: %w", err)
	}
	err = tx.QueryRow(ctx, `
		SELECT m.kind, m.ended_at IS NOT NULL, c.record_only, c.consult_date, c.utc_offset_minutes
		FROM medications m JOIN consultations c ON c.id = m.consultation_id
		WHERE m.id = $1 AND m.consultation_id = $2 FOR UPDATE OF m
	`, medicationID, consultationID).Scan(&t.kind, &t.ended, &t.recordOnly, &t.consultDate, &t.offset)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, ErrMedicationNotFound
	}
	if err != nil {
		return t, fmt.Errorf("locking the medication: %w", err)
	}
	return t, nil
}

// checkTarget is what only an as-needed medication of a consultation that keeps registrations accepts.
func (t medicationTarget) checkTarget() error {
	if t.kind != KindAsNeeded {
		return ErrNotAsNeeded
	}
	if t.recordOnly {
		return ErrRecordOnly
	}
	return nil
}

// checkRecord is what registering a NEW dose asks on top of the target: a medication still in use and an acceptable hour.
func (t medicationTarget) checkRecord(in GivenInput, now time.Time) error {
	if err := t.checkTarget(); err != nil {
		return err
	}
	if t.ended {
		return ErrMedicationEnded
	}
	return t.checkWhen(in, now)
}

// insertGiven counts what the medication already has (under its lock, so a race can't pass the ceiling) and inserts.
func insertGiven(ctx context.Context, tx pgx.Tx, medicationID uuid.UUID, at time.Time, note *string, actor Actor) (uuid.UUID, error) {
	var count int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM as_needed_doses WHERE medication_id = $1`, medicationID).Scan(&count); err != nil {
		return uuid.Nil, fmt.Errorf("counting the registered doses: %w", err)
	}
	if count >= maxGivenPerMedication {
		return uuid.Nil, ErrGivenLimit
	}
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO as_needed_doses (medication_id, given_at, note, recorded_by_account_id)
		VALUES ($1, $2, $3, $4) RETURNING id
	`, medicationID, at, note, nilIfZero(actor.AccountID)).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("registering the dose: %w", err)
	}
	return id, nil
}

// checkWhen refuses an hour ahead of the server's clock and a day before the consultation's own date (read in the device's
// zone, else the consultation's).
func (t medicationTarget) checkWhen(in GivenInput, now time.Time) error {
	if in.GivenAt.After(now.Add(givenClockSlack)) {
		return ErrGivenFuture
	}
	offset := 0
	switch {
	case in.UTCOffsetMinutes != nil:
		offset = *in.UTCOffsetMinutes
	case t.offset != nil:
		offset = *t.offset
	}
	local := in.GivenAt.In(time.FixedZone("device", offset*60)).Format(time.DateOnly)
	if local < t.consultDate.Format(time.DateOnly) {
		return ErrGivenBeforeConsultation
	}
	return nil
}

// RecordGiven registers one time the medication was given, by the actor. ErrMedicationNotFound if it isn't of the
// consultation; ErrNotAsNeeded, ErrRecordOnly, ErrMedicationEnded, ErrGivenFuture, ErrGivenBeforeConsultation or
// ErrGivenLimit when a rule says no. Nothing is written then.
func (r *Repository) RecordGiven(ctx context.Context, consultationID, medicationID uuid.UUID, in GivenInput, actor Actor) (*GivenDose, error) {
	note, err := cleanNote(in.Note)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning the registration: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	target, err := lockMedication(ctx, tx, consultationID, medicationID)
	if err != nil {
		return nil, err
	}
	if err := target.checkRecord(in, r.now()); err != nil {
		return nil, err
	}
	id, err := insertGiven(ctx, tx, medicationID, in.GivenAt, note, actor)
	if err != nil {
		return nil, err
	}
	given, err := readGiven(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the registration: %w", err)
	}
	return given, nil
}

// UpdateGiven corrects the hour and the note of a registered dose. Only who registered it or who can do everything
// (ErrGivenForbidden otherwise); allowed with the medication no longer used. The hour keeps the rules of registering.
func (r *Repository) UpdateGiven(ctx context.Context, consultationID, medicationID, givenID uuid.UUID, in GivenInput, actor Actor) (*GivenDose, error) {
	note, err := cleanNote(in.Note)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning the correction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	target, err := lockForChange(ctx, tx, consultationID, medicationID, givenID, actor)
	if err != nil {
		return nil, err
	}
	if err := target.checkWhen(in, r.now()); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE as_needed_doses SET given_at = $2, note = $3, updated_at = $4 WHERE id = $1
	`, givenID, in.GivenAt, note, r.now()); err != nil {
		return nil, fmt.Errorf("correcting the dose: %w", err)
	}
	given, err := readGiven(ctx, tx, givenID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the correction: %w", err)
	}
	return given, nil
}

// DeleteGiven deletes a registered dose, with the same rule of who as correcting it. Deleting one that is gone is
// ErrGivenNotFound.
func (r *Repository) DeleteGiven(ctx context.Context, consultationID, medicationID, givenID uuid.UUID, actor Actor) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning the deletion: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := lockForChange(ctx, tx, consultationID, medicationID, givenID, actor); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM as_needed_doses WHERE id = $1`, givenID); err != nil {
		return fmt.Errorf("deleting the dose: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the deletion: %w", err)
	}
	return nil
}

// lockForChange locks the medication, checks it is an as-needed one of that consultation and that the actor may change the
// registered dose: what correcting and deleting have in common. The caller keeps the transaction.
func lockForChange(ctx context.Context, tx pgx.Tx, consultationID, medicationID, givenID uuid.UUID, actor Actor) (medicationTarget, error) {
	target, err := lockMedication(ctx, tx, consultationID, medicationID)
	if err != nil {
		return target, err
	}
	if err := target.checkTarget(); err != nil {
		return target, err
	}
	return target, changeAllowed(ctx, tx, medicationID, givenID, actor)
}

// changeAllowed reads the author of the registered dose (it must be of this medication) and decides who may change it:
// whoever registered it or who can do everything — decided here with the medication locked, never from what a screen showed.
func changeAllowed(ctx context.Context, tx pgx.Tx, medicationID, givenID uuid.UUID, actor Actor) error {
	var author *uuid.UUID
	err := tx.QueryRow(ctx, `SELECT recorded_by_account_id FROM as_needed_doses WHERE id = $1 AND medication_id = $2`, givenID, medicationID).Scan(&author)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrGivenNotFound
	}
	if err != nil {
		return fmt.Errorf("reading the registered dose: %w", err)
	}
	if !mayChangeGiven(actor, author) {
		return ErrGivenForbidden
	}
	return nil
}

// mayChangeGiven is the rule of who corrects or deletes: who can do everything, or whoever registered it.
func mayChangeGiven(a Actor, author *uuid.UUID) bool {
	return a.Full || (author != nil && a.AccountID != uuid.Nil && *author == a.AccountID)
}

// readGiven reads one registered dose with the first name of its author.
func readGiven(ctx context.Context, q querier, id uuid.UUID) (*GivenDose, error) {
	var g GivenDose
	err := q.QueryRow(ctx, `
		SELECT g.id, g.given_at, g.note, g.recorded_by_account_id, a.first_name, g.updated_at
		FROM as_needed_doses g LEFT JOIN accounts a ON a.id = g.recorded_by_account_id WHERE g.id = $1
	`, id).Scan(&g.ID, &g.GivenAt, &g.Note, &g.RecordedBy, &g.RecordedByName, &g.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("reading the registered dose: %w", err)
	}
	return &g, nil
}

func nilIfZero(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}
