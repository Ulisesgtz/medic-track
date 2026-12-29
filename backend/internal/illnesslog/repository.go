package illnesslog

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Repository runs the log's SQL. Inside a transaction only the transaction is used (never the pool): a request that holds a
// connection and asks for a second one can starve the pool when several arrive at once (the lesson of specs/045).
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository creates a Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

// querier is what a pool and a transaction have in common.
type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// entrySelect reads an entry with the first names of who wrote it and who corrected it (the e-mail is never read) and the
// consultation it is linked to.
const entrySelect = `
	SELECT e.id, e.recorded_at, e.utc_offset_minutes, e.temperature_tenths, e.measure_site, e.note,
	       e.consultation_id, co.doctor_name, to_char(co.consult_date, 'YYYY-MM-DD'),
	       e.created_by_account_id, cb.first_name, e.created_at, kb.first_name, e.corrected_at, e.version
	FROM illness_log_entries e
	LEFT JOIN consultations co ON co.id = e.consultation_id
	LEFT JOIN accounts cb ON cb.id = e.created_by_account_id
	LEFT JOIN accounts kb ON kb.id = e.corrected_by_account_id`

func scanEntry(row pgx.Row) (Entry, error) {
	var e Entry
	var consultationID *uuid.UUID
	var doctor, date *string
	err := row.Scan(&e.ID, &e.RecordedAt, &e.UTCOffsetMinutes, &e.TemperatureTenths, &e.MeasureSite, &e.Note,
		&consultationID, &doctor, &date, &e.CreatedByID, &e.CreatedByName, &e.CreatedAt, &e.CorrectedByName, &e.CorrectedAt, &e.Version)
	if err != nil {
		return Entry{}, err
	}
	if consultationID != nil && doctor != nil && date != nil {
		e.Consultation = &ConsultationRef{ID: *consultationID, DoctorName: *doctor, Date: *date}
	}
	e.Symptoms = []Symptom{}
	return e, nil
}

// subjectWhere is the condition of an entry belonging to the subject, with its id as the argument `pos`. A child's entries
// filter by child_id, so nothing of a person ever shows in a child (and the other way round).
func subjectWhere(s Subject, pos int) (string, any) {
	if s.IsChild() {
		return fmt.Sprintf("e.child_id = $%d", pos), *s.ChildID
	}
	return fmt.Sprintf("e.child_id IS NULL AND e.account_id = $%d", pos), s.AccountID
}

// loadSymptoms fills the symptoms of the entries with their names (a retired symptom still shows), in the catalog's order.
func loadSymptoms(ctx context.Context, q querier, entries []Entry) error {
	if len(entries) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(entries))
	at := make(map[uuid.UUID]int, len(entries))
	for i, e := range entries {
		ids[i] = e.ID
		at[e.ID] = i
	}
	rows, err := q.Query(ctx, `
		SELECT l.entry_id, s.code, s.name
		FROM illness_log_symptoms l JOIN symptoms s ON s.code = l.symptom_code
		WHERE l.entry_id = ANY($1) ORDER BY s.sort_order, s.code`, ids)
	if err != nil {
		return fmt.Errorf("reading the symptoms of the entries: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var s Symptom
		if err := rows.Scan(&id, &s.Code, &s.Name); err != nil {
			return fmt.Errorf("scanning a symptom: %w", err)
		}
		entries[at[id]].Symptoms = append(entries[at[id]].Symptoms, s)
	}
	return rows.Err()
}

func readEntry(ctx context.Context, q querier, id uuid.UUID) (*Entry, error) {
	e, err := scanEntry(q.QueryRow(ctx, entrySelect+` WHERE e.id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("reading the entry: %w", err)
	}
	list := []Entry{e}
	if err := loadSymptoms(ctx, q, list); err != nil {
		return nil, err
	}
	return &list[0], nil
}

var (
	beforeBirthError = ValidationErrors{{Field: "recordedAt", Message: CodeBeforeBirth}}
	badConsultation  = ValidationErrors{{Field: "consultationId", Message: CodeInvalid}}
	badSymptoms      = ValidationErrors{{Field: "symptomCodes", Message: CodeInvalid}}
)

// lockSubject locks the row of the child (or of the person's account) for the whole transaction, so simultaneous requests can't
// pass the cap together and nobody moves the birth date meanwhile. It returns the owner account and, for a child, the birth date.
func lockSubject(ctx context.Context, tx pgx.Tx, s Subject) (uuid.UUID, *time.Time, error) {
	if s.IsChild() {
		var accountID uuid.UUID
		var birth time.Time
		err := tx.QueryRow(ctx, `SELECT account_id, birth_date FROM children WHERE id = $1 FOR UPDATE`, *s.ChildID).Scan(&accountID, &birth)
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, nil, ErrSubjectNotFound
		}
		if err != nil {
			return uuid.Nil, nil, fmt.Errorf("locking the child: %w", err)
		}
		return accountID, &birth, nil
	}
	var id uuid.UUID
	// NO KEY: see supplement.lockRoutine (FOR UPDATE would deadlock with a write that names the account).
	err := tx.QueryRow(ctx, `SELECT id FROM accounts WHERE id = $1 FOR NO KEY UPDATE`, s.AccountID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, nil, ErrSubjectNotFound
	}
	if err != nil {
		return uuid.Nil, nil, fmt.Errorf("locking the account: %w", err)
	}
	return id, nil, nil
}

// checkBirth is the local date of the entry (its instant read in the offset of who wrote it) against the birth date.
func checkBirth(c Cleaned, birth *time.Time) error {
	if birth == nil {
		return nil
	}
	local := c.RecordedAt.Add(time.Duration(c.UTCOffsetMinutes) * time.Minute)
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	b := time.Date(birth.Year(), birth.Month(), birth.Day(), 0, 0, 0, 0, time.UTC)
	if day.Before(b) {
		return beforeBirthError
	}
	return nil
}

// checkConsultation is that the linked consultation is of the same person: a child's consultation for the child, one of the
// person's own (no child) for the person.
func checkConsultation(ctx context.Context, tx pgx.Tx, s Subject, accountID uuid.UUID, id *uuid.UUID) error {
	if id == nil {
		return nil
	}
	var ok bool
	var err error
	if s.IsChild() {
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM consultations WHERE id = $1 AND child_id = $2)`, *id, *s.ChildID).Scan(&ok)
	} else {
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM consultations WHERE id = $1 AND child_id IS NULL AND account_id = $2)`, *id, accountID).Scan(&ok)
	}
	if err != nil {
		return fmt.Errorf("checking the consultation: %w", err)
	}
	if !ok {
		return badConsultation
	}
	return nil
}

// Create writes an entry down in one transaction with the subject's row locked: the cap of MaxPerSubject, the date against the
// birth, the linked consultation and the symptoms (only active ones) are all checked there.
func (r *Repository) Create(ctx context.Context, s Subject, actor uuid.UUID, c Cleaned) (*Entry, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	accountID, err := guardCreate(ctx, tx, s, c)
	if err != nil {
		return nil, err
	}
	var id uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO illness_log_entries (account_id, child_id, recorded_at, utc_offset_minutes, temperature_tenths, measure_site, note,
		                                 consultation_id, created_by_account_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
		accountID, s.ChildID, c.RecordedAt, c.UTCOffsetMinutes, c.TemperatureTenths, c.MeasureSite, c.Note, c.ConsultationID, actor).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("writing the entry: %w", err)
	}
	if err := replaceSymptoms(ctx, tx, id, c.SymptomCodes, []string{}); err != nil {
		return nil, err
	}
	e, err := readEntry(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the entry: %w", err)
	}
	return e, nil
}

// guardCreate locks the subject and checks what Create needs before writing: the date against the birth, the cap and the linked
// consultation. It returns the owner account.
func guardCreate(ctx context.Context, tx pgx.Tx, s Subject, c Cleaned) (uuid.UUID, error) {
	accountID, birth, err := lockSubject(ctx, tx, s)
	if err != nil {
		return uuid.Nil, err
	}
	if err := checkBirth(c, birth); err != nil {
		return uuid.Nil, err
	}
	where, arg := subjectWhere(s, 1)
	var count int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM illness_log_entries e WHERE `+where, arg).Scan(&count); err != nil {
		return uuid.Nil, fmt.Errorf("counting the entries: %w", err)
	}
	if count >= MaxPerSubject {
		return uuid.Nil, ErrLimitExceeded
	}
	return accountID, checkConsultation(ctx, tx, s, accountID, c.ConsultationID)
}

// List is a page of the subject's entries, the most recent first. The cursor is `recordedAt|id` (microseconds), base64url: it
// holds no health data. The total is of the subject (with the consultation filter), not of the page.
func (r *Repository) List(ctx context.Context, s Subject, q ListQuery) (Page, error) {
	where, arg := subjectWhere(s, 1)
	args := []any{arg}
	filter := where
	if q.ConsultationID != nil {
		args = append(args, *q.ConsultationID)
		filter += fmt.Sprintf(" AND e.consultation_id = $%d", len(args))
	}
	var total int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM illness_log_entries e WHERE `+filter, args...).Scan(&total); err != nil {
		return Page{}, fmt.Errorf("counting the entries: %w", err)
	}

	pageWhere := filter
	if q.Before != "" {
		at, id, ok := decodeCursor(q.Before)
		if !ok {
			return Page{}, ValidationErrors{{Field: "before", Message: CodeInvalid}}
		}
		args = append(args, at, id)
		pageWhere += fmt.Sprintf(" AND (e.recorded_at, e.id) < ($%d, $%d)", len(args)-1, len(args))
	}
	limit := pageLimit(q.Limit)
	entries, err := r.queryEntries(ctx, pageWhere, args, limit+1)
	if err != nil {
		return Page{}, err
	}
	page := Page{Total: total}
	if len(entries) > limit {
		entries = entries[:limit]
		last := entries[len(entries)-1]
		c := encodeCursor(last.RecordedAt, last.ID)
		page.NextCursor = &c
	}
	if err := loadSymptoms(ctx, r.pool, entries); err != nil {
		return Page{}, err
	}
	page.Entries = entries
	return page, nil
}

// pageLimit is the size asked for, or the default when it is missing or out of range.
func pageLimit(asked int) int {
	if asked < 1 || asked > MaxPageSize {
		return DefaultPageSize
	}
	return asked
}

// queryEntries reads up to n entries (most recent first) that match the where clause.
func (r *Repository) queryEntries(ctx context.Context, where string, args []any, n int) ([]Entry, error) {
	args = append(args, n)
	rows, err := r.pool.Query(ctx, entrySelect+` WHERE `+where+fmt.Sprintf(` ORDER BY e.recorded_at DESC, e.id DESC LIMIT $%d`, len(args)), args...)
	if err != nil {
		return nil, fmt.Errorf("listing the entries: %w", err)
	}
	defer rows.Close()
	entries := []Entry{}
	for rows.Next() {
		e, err := scanEntry(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning an entry: %w", err)
		}
		entries = append(entries, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("listing the entries: %w", err)
	}
	return entries, nil
}

func encodeCursor(at time.Time, id uuid.UUID) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(at.UnixMicro(), 10) + "|" + id.String()))
}

func decodeCursor(s string) (time.Time, uuid.UUID, bool) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return time.Time{}, uuid.Nil, false
	}
	micros, idText, ok := strings.Cut(string(raw), "|")
	if !ok {
		return time.Time{}, uuid.Nil, false
	}
	n, err := strconv.ParseInt(micros, 10, 64)
	if err != nil {
		return time.Time{}, uuid.Nil, false
	}
	id, err := uuid.Parse(idText)
	if err != nil {
		return time.Time{}, uuid.Nil, false
	}
	return time.UnixMicro(n).UTC(), id, true
}
