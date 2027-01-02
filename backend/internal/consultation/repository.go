package consultation

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

// Repository persists Consultation, Medication and Dose records.
type Repository struct {
	pool *pgxpool.Pool
	// photos keeps the photos in the bucket (specs/084); nil keeps them in the database.
	photos *photos.Service
	// now is the clock each dose's Status is read with (specs/013): the server's, so every device sees the same.
	now func() time.Time
}

// NewRepository creates a consultation Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool, now: time.Now}
}

// WithPhotos makes the repository read photos from the bucket as well as from the database (specs/084).
func (r *Repository) WithPhotos(p *photos.Service) *Repository {
	r.photos = p
	return r
}

// querier is satisfied by both *pgxpool.Pool and pgx.Tx, so helpers like
// childExists work whether called inside a transaction or not.
type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// rowsQuerier is satisfied by both *pgxpool.Pool and pgx.Tx, for helpers that
// read several rows inside a transaction or outside it.
type rowsQuerier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// symptomsOf returns the symptoms marked on a consultation, in catalog order
// and including retired ones: a retired symptom is no longer offered, but the
// consultations that have it keep showing it (specs/012 FR-008).
func symptomsOf(ctx context.Context, q rowsQuerier, consultationID uuid.UUID) ([]Symptom, error) {
	rows, err := q.Query(ctx, `
		SELECT s.code, s.name, s.category
		FROM consultation_symptoms cs JOIN symptoms s ON s.code = cs.symptom_code
		WHERE cs.consultation_id = $1 ORDER BY s.sort_order
	`, consultationID)
	if err != nil {
		return nil, fmt.Errorf("querying consultation symptoms: %w", err)
	}
	defer rows.Close()

	symptoms := make([]Symptom, 0)
	for rows.Next() {
		var sym Symptom
		if err := rows.Scan(&sym.Code, &sym.Name, &sym.Category); err != nil {
			return nil, fmt.Errorf("scanning consultation symptom: %w", err)
		}
		symptoms = append(symptoms, sym)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating consultation symptoms: %w", err)
	}
	return symptoms, nil
}

// childExists reports whether a child with the given id exists — used to
// distinguish "no consultations yet" from "no such child" (FR-001/FR-002).
func childExists(ctx context.Context, q querier, childID uuid.UUID) (bool, error) {
	var exists bool
	err := q.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM children WHERE id = $1)`, childID).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("checking child existence: %w", err)
	}
	return exists, nil
}

// childIDColumn reads consultations.child_id (alias c) as a uuid: uuid.Nil for a person's own consultation (specs/058).
const childIDColumn = `coalesce(c.child_id, '00000000-0000-0000-0000-000000000000'::uuid)`

// summaryColumns are the columns of the consultations list, in the order scanSummaries reads them (alias c).
var summaryColumns = `c.id, ` + childIDColumn + `, c.account_id, c.doctor_name, c.consult_date, c.notes, c.created_at, c.record_only,
		       (SELECT count(*) FROM medications m WHERE m.consultation_id = c.id),
		       COALESCE((SELECT array_agg(s.name ORDER BY s.sort_order)
		                 FROM consultation_symptoms cs JOIN symptoms s ON s.code = cs.symptom_code
		                 WHERE cs.consultation_id = c.id), '{}'),
		       ` + validDoctorColumn

// validDoctorColumn is the consultation's directory doctor when its link is valid (specs/099), NULL otherwise.
var validDoctorColumn = `CASE WHEN ` + doctors.ValidLinkSQL("c") + ` THEN c.doctor_id END`

// attachDoctors fills Doctor of every consultation that has a valid DoctorID, with one query for all of them.
func attachDoctors(ctx context.Context, q doctors.RowsQuerier, list []Consultation) error {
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

// summaries reads the rows of a list and fills the doctors of its consultations.
func (r *Repository) summaries(ctx context.Context, rows pgx.Rows) ([]Consultation, error) {
	list, err := scanSummaries(rows)
	if err != nil {
		return nil, err
	}
	rows.Close() // the connection is free for the doctors' query
	if err := attachDoctors(ctx, r.pool, list); err != nil {
		return nil, err
	}
	return list, nil
}

// GetByChild lists a child's consultations, most recent first (FR-001). It
// returns ErrChildNotFound if no child exists for childID.
func (r *Repository) GetByChild(ctx context.Context, childID uuid.UUID) ([]Consultation, error) {
	exists, err := childExists(ctx, r.pool, childID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrChildNotFound
	}

	rows, err := r.pool.Query(ctx, `
		SELECT `+summaryColumns+`
		FROM consultations c WHERE c.child_id = $1 ORDER BY c.consult_date DESC
	`, childID)
	if err != nil {
		return nil, fmt.Errorf("querying consultations: %w", err)
	}
	defer rows.Close()

	return r.summaries(ctx, rows)
}

// ListOwn lists a person's own consultations (specs/058), most recent first, in the shape of GetByChild.
// ErrAccountNotFound if no such account.
func (r *Repository) ListOwn(ctx context.Context, accountID uuid.UUID) ([]Consultation, error) {
	if err := accountExists(ctx, r.pool, accountID); err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
		SELECT `+summaryColumns+`
		FROM consultations c WHERE c.child_id IS NULL AND c.account_id = $1 ORDER BY c.consult_date DESC, c.created_at DESC
	`, accountID)
	if err != nil {
		return nil, fmt.Errorf("querying own consultations: %w", err)
	}
	defer rows.Close()
	return r.summaries(ctx, rows)
}

// accountExists is ErrAccountNotFound when there is no account with that id.
func accountExists(ctx context.Context, q querier, accountID uuid.UUID) error {
	var exists bool
	if err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1)`, accountID).Scan(&exists); err != nil {
		return fmt.Errorf("checking account existence: %w", err)
	}
	if !exists {
		return ErrAccountNotFound
	}
	return nil
}

// scanSummaries reads the rows of the consultations list (the columns GetByChild and Search select, in that order) into
// summaries; an empty result is an empty slice, never nil.
func scanSummaries(rows pgx.Rows) ([]Consultation, error) {
	consultations := make([]Consultation, 0)
	for rows.Next() {
		var c Consultation
		if err := rows.Scan(&c.ID, &c.ChildID, &c.AccountID, &c.DoctorName, &c.ConsultDate, &c.Notes, &c.CreatedAt, &c.RecordOnly, &c.MedicationCount, &c.SymptomNames, &c.DoctorID); err != nil {
			return nil, fmt.Errorf("scanning consultation: %w", err)
		}
		consultations = append(consultations, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating consultations: %w", err)
	}

	return consultations, nil
}

// Create persists a consultation with its medications and, for every
// medication with a StartTime, all of its expected doses — all inside one
// transaction (research.md). It returns ErrChildNotFound if childID doesn't
// exist.
func (r *Repository) Create(ctx context.Context, childID uuid.UUID, c *Consultation) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning transaction: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // rollback is a no-op after a successful commit

	exists, err := childExists(ctx, tx, childID)
	if err != nil {
		return err
	}
	if !exists {
		return ErrChildNotFound
	}

	c.ChildID = childID
	now := r.now() // one reading for every dose's status in this response
	accountID, plan, err := accountPlanOf(ctx, tx, childID, true)
	if err != nil {
		return err
	}
	c.AccountID = accountID
	if err := checkPlan(ctx, tx, accountID, plan, c, now); err != nil {
		return err
	}
	return r.insert(ctx, tx, c, now)
}

// CreateOwn persists a person's own consultation (specs/058): no child, the account is the patient. Like Create it is one
// transaction and locks the account row first; then the paid plan (*PlanLimitError own_consultations: their own account or a
// family that pays, the same rule as their own routines) and the photo cap. The free plan's rules of specs/030 don't apply:
// they are about the children. ErrAccountNotFound if there is no such account.
func (r *Repository) CreateOwn(ctx context.Context, accountID uuid.UUID, c *Consultation) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning transaction: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // rollback is a no-op after a successful commit

	paid, err := personalPlanOf(ctx, tx, accountID, true)
	if err != nil {
		return err
	}
	if !paid {
		return &PlanLimitError{Reason: PlanLimitOwnConsultations}
	}
	c.ChildID = uuid.Nil
	c.AccountID = accountID
	return r.insert(ctx, tx, c, r.now())
}

// personalPlanOf says whether a person's own things are on the paid plan (supplement.PersonalPlanSQL). `lock` takes the
// account row FOR NO KEY UPDATE, so the requests of one account are decided one after the other. ErrAccountNotFound if none.
// Never the stronger FOR UPDATE: a mark or a registration already holds its dose or consultation and then asks FOR KEY SHARE
// of the account (the foreign key of its author), so it and the request holding the account would deadlock.
func personalPlanOf(ctx context.Context, q querier, accountID uuid.UUID, lock bool) (bool, error) {
	query := `SELECT ` + supplement.PersonalPlanSQL + ` FROM accounts a WHERE a.id = $1`
	if lock {
		query += ` FOR NO KEY UPDATE OF a`
	}
	var paid bool
	err := q.QueryRow(ctx, query, accountID).Scan(&paid)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrAccountNotFound
	}
	if err != nil {
		return false, fmt.Errorf("reading the person's plan: %w", err)
	}
	return paid, nil
}

// childParam is the child of a consultation as a query argument: NULL for a person's own.
func childParam(childID uuid.UUID) *uuid.UUID {
	if childID == uuid.Nil {
		return nil
	}
	return &childID
}

// insert writes a consultation whose account (and child, if any) are already decided and locked, with its symptoms,
// medications and doses, and commits. The photo cap is checked here, on the consultation's account.
func (r *Repository) insert(ctx context.Context, tx pgx.Tx, c *Consultation, now time.Time) error {
	if err := checkPhotoCap(ctx, tx, c.AccountID, c); err != nil {
		return err
	}
	if err := insertConsultationRow(ctx, tx, c); err != nil {
		return err
	}
	if err := insertSymptoms(ctx, tx, c); err != nil {
		return err
	}
	for i := range c.Medications {
		if err := insertMedication(ctx, tx, c, &c.Medications[i], now); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing transaction: %w", err)
	}
	return nil
}

// insertConsultationRow writes the consultation itself and fills its id, creation time and, if it is linked, its doctor.
func insertConsultationRow(ctx context.Context, tx pgx.Tx, c *Consultation) error {
	stored := c.Photo
	if stored == nil || c.PhotoRef != nil {
		stored = []byte{} // the column is NOT NULL: "no photo", or one that lives in the bucket, is an empty one
	}
	var object, kind *string
	var size *int
	if ref := c.PhotoRef; ref != nil {
		object, size, kind = &ref.Object, &ref.Size, &ref.Type
	}
	// The doctor is kept only if it is a doctor of this family's directory right now (specs/099); otherwise no link, no error.
	var err error
	c.DoctorID, err = doctors.ValidOrNil(ctx, tx, c.DoctorID, c.AccountID)
	if err != nil {
		return err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO consultations (child_id, account_id, doctor_name, doctor_id, consult_date, photo, notes, record_only, utc_offset_minutes,
		                           photo_object, photo_size, photo_type)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		RETURNING id, created_at
	`, childParam(c.ChildID), c.AccountID, c.DoctorName, c.DoctorID, c.ConsultDate, stored, c.Notes, c.RecordOnly,
		offsetMinutes(c.ScheduleLocation, c.ConsultDate), object, size, kind,
	).Scan(&c.ID, &c.CreatedAt)
	if err != nil {
		return fmt.Errorf("inserting consultation: %w", err)
	}
	if c.DoctorID == nil {
		return nil
	}
	one := []Consultation{{DoctorID: c.DoctorID}}
	if err := attachDoctors(ctx, tx, one); err != nil {
		return err
	}
	c.Doctor = one[0].Doctor
	return nil
}

// insertSymptoms writes the consultation's symptoms.
func insertSymptoms(ctx context.Context, tx pgx.Tx, c *Consultation) error {
	c.Symptoms = []Symptom{}
	codes := uniqueCodes(c.SymptomCodes)
	if len(codes) == 0 {
		return nil
	}
	// The child and the account are the consultation's own (the database checks the pair), never the request's, and
	// only active catalog symptoms are accepted: fewer rows than (distinct) codes means one is unknown or retired, and
	// the whole consultation is rolled back (specs/012 research R4).
	tag, err := tx.Exec(ctx, `
		INSERT INTO consultation_symptoms (consultation_id, child_id, account_id, symptom_code)
		SELECT co.id, co.child_id, co.account_id, s.code
		FROM consultations co JOIN symptoms s ON s.code = ANY($2) AND s.active
		WHERE co.id = $1
	`, c.ID, codes)
	if err != nil {
		return fmt.Errorf("inserting consultation symptoms: %w", err)
	}
	if tag.RowsAffected() != int64(len(codes)) {
		return ErrSymptomNotAvailable
	}
	c.Symptoms, err = symptomsOf(ctx, tx, c.ID)
	return err
}

// insertMedication writes one medication of the consultation and, if it has a schedule, its doses.
func insertMedication(ctx context.Context, tx pgx.Tx, c *Consultation, med *Medication, now time.Time) error {
	med.ConsultationID = c.ID
	err := tx.QueryRow(ctx, `
		INSERT INTO medications (consultation_id, name, kind, indication, frequency_hours, duration_days, start_time, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())
		RETURNING id, created_at
	`, med.ConsultationID, med.Name, kindOrDefault(med.Kind), med.Indication, scheduleValue(med, med.FrequencyHours), scheduleValue(med, med.DurationDays), med.StartTime,
	).Scan(&med.ID, &med.CreatedAt)
	if err != nil {
		return fmt.Errorf("inserting medication: %w", err)
	}
	if med.Kind == KindAsNeeded {
		return nil // no schedule, so no doses (specs/095)
	}
	loc := c.ScheduleLocation
	if loc == nil {
		loc = c.ConsultDate.Location()
	}
	for _, scheduledAt := range generateDoseSchedule(c.ConsultDate, loc, med) {
		dose := Dose{MedicationID: med.ID, ScheduledAt: scheduledAt, Status: StatusAt(scheduledAt, false, med.FrequencyHours, nil, now)}
		err = tx.QueryRow(ctx, `
			INSERT INTO doses (medication_id, scheduled_at)
			VALUES ($1, $2)
			RETURNING id, created_at
		`, dose.MedicationID, dose.ScheduledAt,
		).Scan(&dose.ID, &dose.CreatedAt)
		if err != nil {
			return fmt.Errorf("inserting dose: %w", err)
		}
		med.Doses = append(med.Doses, dose)
	}
	// A consultation of a past date already has unregistered doses: the same answer the detail gives (specs/020).
	med.ExtendableDoses = len(uncoveredUnregistered(med.Doses, nil))
	return nil
}

// hasScheduled reports whether any medication of the consultation has a schedule.
func hasScheduled(c *Consultation) bool {
	for _, m := range c.Medications {
		if m.Kind != KindAsNeeded {
			return true
		}
	}
	return false
}

// scheduleValue is a frequency or a duration as the database keeps it: NULL for an as-needed medication, which has none.
func scheduleValue(med *Medication, n int) *int {
	if med.Kind == KindAsNeeded {
		return nil
	}
	return &n
}

// planPaid is the value of accounts.plan that lifts the free plan's consultation rules (account.PlanPaid; this package
// reads the column directly, as it does the children's, so it doesn't import account).
const planPaid = "paid"

// accountPlanOf reads the id and the plan of the account that owns the child — the one place that does (the free plan's
// consultation rules and the paid plan's history both ask). `lock` takes the account row `FOR NO KEY UPDATE` (see
// personalPlanOf) so the requests of one account are checked one after the other (inside a transaction). ErrChildNotFound if
// there is no such child.
func accountPlanOf(ctx context.Context, q querier, childID uuid.UUID, lock bool) (uuid.UUID, string, error) {
	query := `
		SELECT a.id, a.plan::text
		FROM accounts a JOIN children ch ON ch.account_id = a.id
		WHERE ch.id = $1`
	if lock {
		query += ` FOR NO KEY UPDATE OF a`
	}
	var accountID uuid.UUID
	var plan string
	err := q.QueryRow(ctx, query, childID).Scan(&accountID, &plan)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, "", ErrChildNotFound
	}
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("reading the account's plan: %w", err)
	}
	return accountID, plan, nil
}

// checkPlan applies the free plan's rules to a consultation about to be saved (specs/030-reglas-plan-gratis): a free
// account can't save a consultation only as a record, and can't start another while any of its children still has a
// treatment running (a medication not ended with a dose still ahead — the same "active" as the child's overview).
// It locks the account row first, so two requests of the same account are checked one after the other and both can't
// start a treatment. Paid accounts pass untouched; nothing already saved is ever hidden or changed.
//
// Only the children's consultations count (specs/058 research R4): a person's own consultation is the paid plan's, and with
// the plan lapsed it must not keep the account from registering a child's. The caller has locked the account row.
func checkPlan(ctx context.Context, q querier, accountID uuid.UUID, plan string, c *Consultation, now time.Time) error {
	if plan == planPaid {
		return nil
	}
	if c.RecordOnly {
		return &PlanLimitError{Reason: PlanLimitRecordOnly}
	}

	// A consultation of only «en caso de» medications starts no treatment: it has no doses to run (specs/095, FR-025).
	if !hasScheduled(c) {
		return nil
	}

	var active bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM doses d
			JOIN medications m ON m.id = d.medication_id
			JOIN consultations co ON co.id = m.consultation_id
			WHERE co.account_id = $1 AND co.child_id IS NOT NULL AND m.ended_at IS NULL AND d.scheduled_at > $2
		)
	`, accountID, now).Scan(&active)
	if err != nil {
		return fmt.Errorf("looking for an active treatment: %w", err)
	}
	if active {
		return &PlanLimitError{Reason: PlanLimitActiveTreatment}
	}
	return nil
}

// checkPhotoCap enforces the photo rule on every plan: a consultation needs its prescription photo, unless the account
// already keeps MaxPhotosPerAccount of them — then a photo is refused (ErrPhotoLimit) and one without it is saved. The
// caller has already locked the account row, so two requests can't both take the last place. A person's own consultations
// count in the same cap: it is the same account (specs/058).
func checkPhotoCap(ctx context.Context, q querier, accountID uuid.UUID, c *Consultation) error {
	var kept int
	err := q.QueryRow(ctx, `
		SELECT count(*) FROM consultations co WHERE co.account_id = $1 AND `+photos.HasPhotoSQL("co")+`
	`, accountID).Scan(&kept)
	if err != nil {
		return fmt.Errorf("counting the account's photos: %w", err)
	}
	switch {
	case c.hasPhotoInput() && kept >= MaxPhotosPerAccount:
		return ErrPhotoLimit
	case !c.hasPhotoInput() && kept < MaxPhotosPerAccount:
		return ValidationErrors{{Field: "photoBase64", Message: "prescription photo is required"}}
	}
	return nil
}

// askPhotoRoom is the cheap check before the bucket is used (specs/114): an account that keeps its most photos is refused
// (ErrPhotoLimit) without uploading anything. The writing transaction checks again with the account locked.
func (r *Repository) askPhotoRoom(ctx context.Context, accountID uuid.UUID) error {
	return checkPhotoCap(ctx, r.pool, accountID, &Consultation{Photo: []byte{0}}) // any photo: only whether one more fits
}

// askBeforeUploadOfChild is what a new consultation of a child would be refused for, asked before its photo is uploaded:
// the child (ErrChildNotFound), the free plan's rules and then the photo cap, in the order the transaction asks them.
func (r *Repository) askBeforeUploadOfChild(ctx context.Context, childID uuid.UUID, c *Consultation) error {
	accountID, plan, err := accountPlanOf(ctx, r.pool, childID, false)
	if err != nil {
		return err
	}
	if err := checkPlan(ctx, r.pool, accountID, plan, c, r.now()); err != nil {
		return err
	}
	return r.askPhotoRoom(ctx, accountID)
}

// askBeforeUploadOfPerson is askBeforeUploadOfChild for a person's own consultation.
func (r *Repository) askBeforeUploadOfPerson(ctx context.Context, accountID uuid.UUID) error {
	paid, err := personalPlanOf(ctx, r.pool, accountID, false)
	if err != nil {
		return err
	}
	if !paid {
		return &PlanLimitError{Reason: PlanLimitOwnConsultations}
	}
	return r.askPhotoRoom(ctx, accountID)
}

// askBeforeUploadOfEdit is the same for an edit: one made on an old version is refused (ErrEditConflict), and then the
// photo cap, which replacing the photo a consultation already has does not touch. A consultation that does not exist is
// left to the edit itself to answer.
func (r *Repository) askBeforeUploadOfEdit(ctx context.Context, id uuid.UUID, expected time.Time) error {
	var accountID uuid.UUID
	var hasPhoto bool
	var version time.Time
	err := r.pool.QueryRow(ctx, `SELECT co.account_id, `+photos.HasPhotoSQL("co")+`, coalesce(co.edited_at, co.created_at)
		FROM consultations co WHERE co.id = $1`, id).Scan(&accountID, &hasPhoto, &version)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("reading the consultation's photo: %w", err)
	}
	if !version.Equal(expected) {
		return ErrEditConflict
	}
	if hasPhoto {
		return nil
	}
	return r.askPhotoRoom(ctx, accountID)
}

// generateDoseSchedule computes every expected dose datetime for a
// medication with a StartTime, all at once (research.md): total =
// floor(duration_days*24 / frequency_hours) doses, spaced frequency_hours
// apart starting at consultDate + StartTime read in loc (the parent's time
// zone, so each dose is the real instant they meant). Returns nil if StartTime is
// nil (FR-010).
// offsetMinutes is the UTC offset, in minutes, that loc has on the consultation's date: what is saved with the consultation
// so an edit reads the start times in the same zone they were created in (bugfix/054). A nil loc is UTC, as in
// generateDoseSchedule.
func offsetMinutes(loc *time.Location, consultDate time.Time) int {
	if loc == nil {
		return 0
	}
	_, seconds := time.Date(consultDate.Year(), consultDate.Month(), consultDate.Day(), 12, 0, 0, 0, loc).Zone()
	return seconds / 60
}

func generateDoseSchedule(consultDate time.Time, loc *time.Location, med *Medication) []time.Time {
	if med.StartTime == nil {
		return nil
	}
	var startHour, startMinute int
	if n, err := fmt.Sscanf(*med.StartTime, "%d:%d", &startHour, &startMinute); n != 2 || err != nil {
		// Malformed StartTime shouldn't reach here — service.go validates the
		// HH:MM format before Create is ever called — but if it somehow does,
		// generate no doses rather than silently defaulting to midnight.
		return nil
	}

	start := time.Date(
		consultDate.Year(), consultDate.Month(), consultDate.Day(),
		startHour, startMinute, 0, 0, loc,
	)

	totalHours := med.DurationDays * 24
	total := totalHours / med.FrequencyHours

	schedule := make([]time.Time, 0, total)
	for i := 0; i < total; i++ {
		schedule = append(schedule, start.Add(time.Duration(i*med.FrequencyHours)*time.Hour))
	}
	return schedule
}

// GetByID retrieves a consultation with its medications and their doses
// (doses ordered oldest-first). Returns ErrConsultationNotFound if no
// consultation exists for id.
func (r *Repository) GetByID(ctx context.Context, id uuid.UUID) (*Consultation, error) {
	return r.getByID(ctx, id, true)
}

// getByID is GetByID, reading the photo only when asked (the history's PDF asks for each photo apart, specs/050).
func (r *Repository) getByID(ctx context.Context, id uuid.UUID, withPhoto bool) (*Consultation, error) {
	c, err := r.loadConsultationRow(ctx, id, withPhoto)
	if err != nil {
		return nil, err
	}
	if err := r.attachDetails(ctx, c); err != nil {
		return nil, err
	}
	return c, nil
}

// attachDetails fills what hangs from the consultation: its doctor, symptoms, medications and, for each one, its doses and extensions.
func (r *Repository) attachDetails(ctx context.Context, c *Consultation) error {
	var err error
	if c.DoctorID != nil {
		one := []Consultation{{DoctorID: c.DoctorID}}
		if err = attachDoctors(ctx, r.pool, one); err != nil {
			return err
		}
		c.Doctor = one[0].Doctor
	}
	if c.Symptoms, err = symptomsOf(ctx, r.pool, c.ID); err != nil {
		return err
	}
	if c.Medications, err = r.loadMedications(ctx, c.ID); err != nil {
		return err
	}
	meds := make(map[uuid.UUID]*Medication, len(c.Medications))
	for i := range c.Medications {
		meds[c.Medications[i].ID] = &c.Medications[i]
	}
	if err = addGivenTo(ctx, r.pool, meds); err != nil {
		return err
	}
	now := r.now()
	for i := range c.Medications {
		if err = r.attachSchedule(ctx, &c.Medications[i], now); err != nil {
			return err
		}
	}
	return nil
}

// attachSchedule fills a medication's doses (with their status at `now`), how many could be extended and its extensions.
func (r *Repository) attachSchedule(ctx context.Context, med *Medication, now time.Time) error {
	var err error
	if med.Doses, err = r.loadDoses(ctx, med, now); err != nil {
		return err
	}
	med.ExtendableDoses = len(uncoveredUnregistered(med.Doses, med.EndedAt))
	med.Extensions, err = extensionsOf(ctx, r.pool, med.ID)
	return err
}

// loadConsultationRow reads the consultation itself (and its photo, from the bucket or the column, if asked).
func (r *Repository) loadConsultationRow(ctx context.Context, id uuid.UUID, withPhoto bool) (*Consultation, error) {
	c := &Consultation{ID: id}
	photo := "photo"
	if !withPhoto {
		photo = "''::bytea"
	}
	var stored storedPhoto
	err := r.pool.QueryRow(ctx, `
		SELECT coalesce(c.child_id, '00000000-0000-0000-0000-000000000000'::uuid), c.account_id, c.doctor_name, c.consult_date, `+photo+`,
		       c.notes, c.created_at, c.record_only, c.edited_at, (SELECT first_name FROM accounts WHERE id = c.edited_by_account_id),
		       c.photo_object, c.photo_size, c.photo_type, `+validDoctorColumn+`
		FROM consultations c WHERE c.id = $1
	`, id).Scan(&c.ChildID, &c.AccountID, &c.DoctorName, &c.ConsultDate, &c.Photo, &c.Notes, &c.CreatedAt, &c.RecordOnly, &c.EditedAt, &c.EditedBy,
		&stored.object, &stored.size, &stored.kind, &c.DoctorID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrConsultationNotFound
		}
		return nil, fmt.Errorf("querying consultation: %w", err)
	}
	if ref := stored.ref(); ref != nil {
		c.PhotoRef = ref
		if withPhoto {
			// A photo in the bucket that cannot be fetched is not a failure of the detail: it goes out without it, and says so.
			if c.Photo, err = r.photos.Load(ctx, *ref); err != nil {
				c.Photo, c.PhotoUnavailable = nil, true
			}
		}
	}
	return c, nil
}

// loadMedications reads the consultation's medications in the order they were created.
func (r *Repository) loadMedications(ctx context.Context, id uuid.UUID) ([]Medication, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, name, kind, indication, coalesce(frequency_hours, 0), coalesce(duration_days, 0), to_char(start_time, 'HH24:MI'), created_at, ended_at
		FROM medications WHERE consultation_id = $1 ORDER BY created_at ASC, id ASC
	`, id)
	if err != nil {
		return nil, fmt.Errorf("querying medications: %w", err)
	}
	defer rows.Close()
	var meds []Medication
	for rows.Next() {
		med := Medication{ConsultationID: id}
		var startTime *string
		if err := rows.Scan(&med.ID, &med.Name, &med.Kind, &med.Indication, &med.FrequencyHours, &med.DurationDays, &startTime, &med.CreatedAt, &med.EndedAt); err != nil {
			return nil, fmt.Errorf("scanning medication: %w", err)
		}
		med.StartTime = startTime
		meds = append(meds, med)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating medications: %w", err)
	}
	return meds, nil
}

// loadDoses reads a medication's doses in time order, each with its status at `now` and who marked it.
func (r *Repository) loadDoses(ctx context.Context, med *Medication, now time.Time) ([]Dose, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT d.id, d.scheduled_at, d.taken, d.created_at, d.covered_by_extension_id IS NOT NULL,
		       COALESCE(d.taken_by_account_id, d.taken_by_child_device_id), COALESCE(a.first_name, tdc.first_name), d.taken_at
		FROM doses d
		LEFT JOIN accounts a ON a.id = d.taken_by_account_id
		LEFT JOIN child_device_links tdl ON tdl.id = d.taken_by_child_device_id
		LEFT JOIN children tdc ON tdc.id = tdl.child_id
		WHERE d.medication_id = $1 ORDER BY d.scheduled_at ASC
	`, med.ID)
	if err != nil {
		return nil, fmt.Errorf("querying doses: %w", err)
	}
	defer rows.Close()
	var doses []Dose
	for rows.Next() {
		dose := Dose{MedicationID: med.ID}
		var by markAuthor
		if err := rows.Scan(&dose.ID, &dose.ScheduledAt, &dose.Taken, &dose.CreatedAt, &dose.Covered, &by.accountID, &by.name, &by.at); err != nil {
			return nil, fmt.Errorf("scanning dose: %w", err)
		}
		dose.TakenBy = by.takenBy()
		dose.Status = StatusAt(dose.ScheduledAt, dose.Taken, med.FrequencyHours, med.EndedAt, now)
		doses = append(doses, dose)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating doses: %w", err)
	}
	return doses, nil
}

// uncoveredUnregistered are the doses an extension would cover (specs/020): "sin registrar" and not yet taken into
// account by an earlier extension. None once the treatment was ended.
func uncoveredUnregistered(doses []Dose, endedAt *time.Time) []Dose {
	if endedAt != nil {
		return nil
	}
	var out []Dose
	for _, d := range doses {
		if d.Status == DoseStatusUnregistered && !d.Covered {
			out = append(out, d)
		}
	}
	return out
}

// extensionsOf reads a medication's extensions, oldest first.
func extensionsOf(ctx context.Context, q rowsQuerier, medicationID uuid.UUID) ([]Extension, error) {
	rows, err := q.Query(ctx, `
		SELECT id, created_at, proposed_doses, added_doses
		FROM medication_extensions WHERE medication_id = $1 ORDER BY created_at ASC, id ASC
	`, medicationID)
	if err != nil {
		return nil, fmt.Errorf("querying extensions: %w", err)
	}
	defer rows.Close()
	var out []Extension
	for rows.Next() {
		var e Extension
		if err := rows.Scan(&e.ID, &e.CreatedAt, &e.ProposedDoses, &e.AddedDoses); err != nil {
			return nil, fmt.Errorf("scanning extension: %w", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// takenByName is the first name that goes on a mark made through the doses table in an UPDATE … RETURNING: the account's, or the
// CHILD's when the mark was made by the child's own phone (specs/047) — never the name the parent gave the phone.
const takenByName = `COALESCE(
	(SELECT first_name FROM accounts WHERE id = doses.taken_by_account_id),
	(SELECT c.first_name FROM child_device_links l JOIN children c ON c.id = l.child_id WHERE l.id = doses.taken_by_child_device_id))`

// markAuthor is the nullable columns of who marked a dose, as the queries scan them.
type markAuthor struct {
	accountID *uuid.UUID
	name      *string
	at        *time.Time
}

// takenBy is nil unless the dose has an author (one marked before specs/032 has none).
func (m markAuthor) takenBy() *TakenBy {
	if m.accountID == nil || m.name == nil || m.at == nil {
		return nil
	}
	return &TakenBy{AccountID: *m.accountID, Name: *m.name, At: *m.at}
}

// authorOrNil is what the doses table stores for who marked: no account (a session without one cannot reach here, but a
// test without a session can) means no author.
func authorOrNil(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}

// UpdateDoseStatus marks or unmarks a dose of the consultation (specs/004, specs/032). Marking is atomic and the FIRST
// mark wins: it only acts if the dose wasn't marked, so two people marking at once leave one mark with the first one's
// author, and the second sees the dose as it already was. Unmarking needs the person to have marked it or to be able to do
// everything (a dose marked before the feature, with no author, only the latter); otherwise ErrDoseForbidden. It scopes
// the update to consultationID, so a dose of another consultation is ErrDoseNotFound. The returned Status is read after the
// change, so a dose marked after its time reads taken.
func (r *Repository) UpdateDoseStatus(ctx context.Context, consultationID, id uuid.UUID, taken bool, actor Actor) (*Dose, error) {
	author := authorOrNil(actor.AccountID)
	device := authorOrNil(actor.DeviceID)

	var query string
	var args []any
	if taken {
		query = `
			UPDATE doses SET taken = true, taken_by_account_id = $3, taken_by_child_device_id = $4, taken_at = now()
			FROM medications m
			WHERE doses.id = $1 AND m.id = doses.medication_id AND m.consultation_id = $2 AND NOT doses.taken
			RETURNING doses.medication_id, doses.scheduled_at, doses.created_at, m.frequency_hours, m.ended_at,
			          COALESCE(doses.taken_by_account_id, doses.taken_by_child_device_id), ` + takenByName + `, doses.taken_at`
		args = []any{id, consultationID, author, device}
	} else {
		query = `
			UPDATE doses SET taken = false, taken_by_account_id = NULL, taken_by_child_device_id = NULL, taken_at = NULL
			FROM medications m
			WHERE doses.id = $1 AND m.id = doses.medication_id AND m.consultation_id = $2
			  AND (NOT doses.taken OR $3::boolean OR doses.taken_by_account_id = $4 OR doses.taken_by_child_device_id = $5)
			RETURNING doses.medication_id, doses.scheduled_at, doses.created_at, m.frequency_hours, m.ended_at,
			          NULL::uuid, NULL::text, NULL::timestamptz`
		args = []any{id, consultationID, actor.Full, author, device}
	}

	dose := &Dose{ID: id, Taken: taken}
	var frequencyHours int
	var endedAt *time.Time
	var by markAuthor
	err := r.pool.QueryRow(ctx, query, args...).Scan(&dose.MedicationID, &dose.ScheduledAt, &dose.CreatedAt, &frequencyHours, &endedAt, &by.accountID, &by.name, &by.at)
	if errors.Is(err, pgx.ErrNoRows) {
		// Nothing changed: the dose isn't there, it was already marked (marking: the first wins, return it as it is) or the
		// person may not unmark it.
		return r.unchangedDose(ctx, consultationID, id, taken)
	}
	if err != nil {
		return nil, fmt.Errorf("updating dose: %w", err)
	}
	dose.TakenBy = by.takenBy()
	dose.Status = StatusAt(dose.ScheduledAt, dose.Taken, frequencyHours, endedAt, r.now())
	return dose, nil
}

// unchangedDose answers an update that changed nothing: ErrDoseNotFound if there is no such dose of that consultation; for
// a mark that found the dose already marked, the dose as it is; for an unmark it may not do, ErrDoseForbidden.
func (r *Repository) unchangedDose(ctx context.Context, consultationID, id uuid.UUID, wantedTaken bool) (*Dose, error) {
	dose := &Dose{ID: id}
	var frequencyHours int
	var endedAt *time.Time
	var by markAuthor
	err := r.pool.QueryRow(ctx, `
		SELECT d.medication_id, d.scheduled_at, d.created_at, d.taken, m.frequency_hours, m.ended_at,
		       COALESCE(d.taken_by_account_id, d.taken_by_child_device_id), COALESCE(a.first_name, tdc.first_name), d.taken_at
		FROM doses d
		JOIN medications m ON m.id = d.medication_id
		LEFT JOIN accounts a ON a.id = d.taken_by_account_id
		LEFT JOIN child_device_links tdl ON tdl.id = d.taken_by_child_device_id
		LEFT JOIN children tdc ON tdc.id = tdl.child_id
		WHERE d.id = $1 AND m.consultation_id = $2
	`, id, consultationID).Scan(&dose.MedicationID, &dose.ScheduledAt, &dose.CreatedAt, &dose.Taken, &frequencyHours, &endedAt, &by.accountID, &by.name, &by.at)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrDoseNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading dose: %w", err)
	}
	if !wantedTaken && dose.Taken {
		return nil, ErrDoseForbidden
	}
	dose.TakenBy = by.takenBy()
	dose.Status = StatusAt(dose.ScheduledAt, dose.Taken, frequencyHours, endedAt, r.now())
	return dose, nil
}

// EndTreatment ends a medication early (specs/016): it records when, once. No dose is touched — the ones that had
// not come yet turn "canceled" when read. Idempotent: ending it again keeps the first moment and gives the same
// result. ErrMedicationNotFound if it doesn't exist or isn't of this consultation; ErrNothingToEnd if it has no doses
// left ahead and wasn't ended (an as-needed medication always ends: specs/095).
func (r *Repository) EndTreatment(ctx context.Context, consultationID, medicationID uuid.UUID) (*Medication, error) {
	now := r.now() // one reading: the doses counted ahead are the ones canceled by the moment stored
	var endedAt *time.Time
	var ahead int
	var kind string
	err := r.pool.QueryRow(ctx, `
		SELECT m.ended_at, (SELECT count(*) FROM doses d WHERE d.medication_id = m.id AND d.scheduled_at > $3), m.kind
		FROM medications m WHERE m.id = $1 AND m.consultation_id = $2
	`, medicationID, consultationID, now).Scan(&endedAt, &ahead, &kind)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrMedicationNotFound
		}
		return nil, fmt.Errorf("reading medication: %w", err)
	}
	if endedAt == nil {
		// An as-needed medication has no doses ahead to wait for: «Ya no se usa» always ends it (specs/095).
		if ahead == 0 && kind != KindAsNeeded {
			return nil, ErrNothingToEnd
		}
		if _, err := r.pool.Exec(ctx, `
			UPDATE medications SET ended_at = $3 WHERE id = $1 AND consultation_id = $2 AND ended_at IS NULL
		`, medicationID, consultationID, now); err != nil {
			return nil, fmt.Errorf("ending treatment: %w", err)
		}
	}

	return r.medicationOf(ctx, consultationID, medicationID)
}

// ExtendTreatment adds `doses` doses to the end of a medication, only because the parent decided so (specs/020): in
// one transaction with the medication locked, it records the decision (account that owns the consultation, what was
// proposed, what was confirmed), marks every unregistered dose as covered and appends the new doses after the last one,
// one frequency apart. Nothing that exists changes. ErrMedicationNotFound if it isn't of this consultation;
// ErrNothingToExtend if it was ended or has no unregistered dose left to cover — which is also what a second attempt
// (another tap, another device) gets, so the same doses are never covered twice.
func (r *Repository) ExtendTreatment(ctx context.Context, consultationID, medicationID uuid.UUID, doses int) (*Medication, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning extension: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := requirePlanForOwnExtension(ctx, tx, consultationID); err != nil {
		return nil, err
	}
	frequencyHours, err := lockExtendableMedication(ctx, tx, consultationID, medicationID)
	if err != nil {
		return nil, err
	}
	last, covering, err := uncoveredAfter(ctx, tx, medicationID, frequencyHours, r.now()) // one reading of the clock for the whole decision
	if err != nil {
		return nil, err
	}
	if len(covering) == 0 {
		return nil, ErrNothingToExtend
	}
	if err := recordExtension(ctx, tx, consultationID, medicationID, covering, last, frequencyHours, doses); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing extension: %w", err)
	}

	return r.medicationOf(ctx, consultationID, medicationID)
}

// medicationOf reads the consultation and answers one of its medications, ErrMedicationNotFound if it has none with that id.
// The photo is not read: nothing of it is answered (specs/114).
func (r *Repository) medicationOf(ctx context.Context, consultationID, medicationID uuid.UUID) (*Medication, error) {
	c, err := r.GetByIDWithoutPhoto(ctx, consultationID)
	if err != nil {
		return nil, err
	}
	for i := range c.Medications {
		if c.Medications[i].ID == medicationID {
			return &c.Medications[i], nil
		}
	}
	return nil, ErrMedicationNotFound
}

// requirePlanForOwnExtension: a person's own treatment is extended only on the paid plan (specs/058); a child's never asks. The
// account is locked before the medication: the order creating and editing take.
func requirePlanForOwnExtension(ctx context.Context, tx pgx.Tx, consultationID uuid.UUID) error {
	var accountID uuid.UUID
	var own bool
	if err := tx.QueryRow(ctx, `SELECT account_id, child_id IS NULL FROM consultations WHERE id = $1`, consultationID).Scan(&accountID, &own); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrMedicationNotFound
		}
		return fmt.Errorf("reading the consultation: %w", err)
	}
	if !own {
		return nil
	}
	paid, err := personalPlanOf(ctx, tx, accountID, true)
	if err != nil {
		return err
	}
	if !paid {
		return &PlanLimitError{Reason: PlanLimitOwnConsultations}
	}
	return nil
}

// lockExtendableMedication locks the medication of the consultation and answers its frequency, or why it cannot be extended.
func lockExtendableMedication(ctx context.Context, tx pgx.Tx, consultationID, medicationID uuid.UUID) (int, error) {
	var frequencyHours int
	var kind string
	var endedAt *time.Time
	if err := tx.QueryRow(ctx, `
		SELECT kind, coalesce(frequency_hours, 0), ended_at FROM medications WHERE id = $1 AND consultation_id = $2 FOR UPDATE
	`, medicationID, consultationID).Scan(&kind, &frequencyHours, &endedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, ErrMedicationNotFound
		}
		return 0, fmt.Errorf("locking medication: %w", err)
	}
	if kind == KindAsNeeded {
		return 0, ErrNotScheduled // there is nothing to extend: no schedule
	}
	if endedAt != nil {
		return 0, ErrNothingToExtend
	}
	return frequencyHours, nil
}

// uncoveredAfter reads the medication's doses: the time of the last one and the ids of the unregistered ones no extension covers.
func uncoveredAfter(ctx context.Context, tx pgx.Tx, medicationID uuid.UUID, frequencyHours int, now time.Time) (time.Time, []string, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, scheduled_at, taken, covered_by_extension_id IS NOT NULL FROM doses WHERE medication_id = $1
	`, medicationID)
	if err != nil {
		return time.Time{}, nil, fmt.Errorf("reading doses: %w", err)
	}
	defer rows.Close()
	var last time.Time
	var covering []string
	for rows.Next() {
		var id uuid.UUID
		var scheduledAt time.Time
		var taken, covered bool
		if err := rows.Scan(&id, &scheduledAt, &taken, &covered); err != nil {
			return time.Time{}, nil, fmt.Errorf("scanning dose: %w", err)
		}
		if scheduledAt.After(last) {
			last = scheduledAt
		}
		if !covered && StatusAt(scheduledAt, taken, frequencyHours, nil, now) == DoseStatusUnregistered {
			covering = append(covering, id.String())
		}
	}
	if err := rows.Err(); err != nil {
		return time.Time{}, nil, fmt.Errorf("iterating doses: %w", err)
	}
	return last, covering, nil
}

// recordExtension writes the extension, covers the unregistered doses and appends the new ones after the last.
func recordExtension(ctx context.Context, tx pgx.Tx, consultationID, medicationID uuid.UUID, covering []string, last time.Time, frequencyHours, doses int) error {
	var extensionID uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO medication_extensions (medication_id, account_id, proposed_doses, added_doses)
		SELECT $1, co.account_id, $2, $3
		FROM consultations co WHERE co.id = $4
		RETURNING id
	`, medicationID, len(covering), doses, consultationID).Scan(&extensionID); err != nil {
		return fmt.Errorf("recording extension: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE doses SET covered_by_extension_id = $1 WHERE id = ANY($2::uuid[])
	`, extensionID, covering); err != nil {
		return fmt.Errorf("covering doses: %w", err)
	}
	step := time.Duration(frequencyHours) * time.Hour
	for k := 1; k <= doses; k++ {
		if _, err := tx.Exec(ctx, `
			INSERT INTO doses (medication_id, scheduled_at, added_by_extension_id) VALUES ($1, $2, $3)
		`, medicationID, last.Add(time.Duration(k)*step), extensionID); err != nil {
			return fmt.Errorf("adding dose: %w", err)
		}
	}
	return nil
}

// GetOverview returns the doses of all the child's consultations scheduled in
// [from, to) and the treatment still running at `now` (the medication whose
// last dose is furthest ahead, plus how many others also have doses ahead).
// Returns ErrChildNotFound if no child exists for childID.
func (r *Repository) GetOverview(ctx context.Context, childID uuid.UUID, from, to, now time.Time) (*ChildOverview, error) {
	exists, err := childExists(ctx, r.pool, childID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrChildNotFound
	}

	overview, err := r.medicationOverview(ctx, `c.child_id = $1`, childID, from, to, now)
	if err != nil {
		return nil, err
	}

	// The doses of the child's active supplement routines count in "Tomas de hoy" too (specs/033), not as a treatment.
	if err := r.addSupplementDoses(ctx, overview, childID, from, to, now); err != nil {
		return nil, err
	}

	return overview, nil
}

// GetOwnOverview is GetOverview for a person's own consultations (specs/058): their doses of [from, to) and their running
// treatment. No supplements here: a person's own routines keep their own routes. ErrAccountNotFound if no such account.
func (r *Repository) GetOwnOverview(ctx context.Context, accountID uuid.UUID, from, to, now time.Time) (*ChildOverview, error) {
	if err := accountExists(ctx, r.pool, accountID); err != nil {
		return nil, err
	}
	return r.medicationOverview(ctx, `c.child_id IS NULL AND c.account_id = $1`, accountID, from, to, now)
}

// medicationOverview reads the medication doses of [from, to) and the running treatment of the consultations that match
// `where` ($1 = subject): a child's (`c.child_id = $1`) or a person's own.
func (r *Repository) medicationOverview(ctx context.Context, where string, subject uuid.UUID, from, to, now time.Time) (*ChildOverview, error) {
	doseRows, err := r.pool.Query(ctx, `
		SELECT d.id, m.consultation_id, m.name, d.scheduled_at, d.taken, m.frequency_hours,
		       COALESCE(d.taken_by_account_id, d.taken_by_child_device_id), COALESCE(a.first_name, tdc.first_name), d.taken_at
		FROM doses d
		JOIN medications m ON m.id = d.medication_id
		JOIN consultations c ON c.id = m.consultation_id
		LEFT JOIN accounts a ON a.id = d.taken_by_account_id
		LEFT JOIN child_device_links tdl ON tdl.id = d.taken_by_child_device_id
		LEFT JOIN children tdc ON tdc.id = tdl.child_id
		WHERE `+where+` AND d.scheduled_at >= $2 AND d.scheduled_at < $3
		  -- A dose canceled by ending the treatment early is not one of today's (specs/016).
		  AND NOT (m.ended_at IS NOT NULL AND d.scheduled_at > m.ended_at AND NOT d.taken)
		ORDER BY d.scheduled_at ASC, m.name ASC
	`, subject, from, to)
	if err != nil {
		return nil, fmt.Errorf("querying doses in range: %w", err)
	}
	defer doseRows.Close()

	overview := &ChildOverview{Doses: make([]DoseOverview, 0)}
	for doseRows.Next() {
		var d DoseOverview
		var frequencyHours int
		var by markAuthor
		if err := doseRows.Scan(&d.ID, &d.ConsultationID, &d.MedicationName, &d.ScheduledAt, &d.Taken, &frequencyHours, &by.accountID, &by.name, &by.at); err != nil {
			return nil, fmt.Errorf("scanning dose: %w", err)
		}
		d.Kind = DoseKindMedication
		d.TakenBy = by.takenBy()
		d.Status = StatusAt(d.ScheduledAt, d.Taken, frequencyHours, nil, now) // canceled ones are filtered out above
		overview.Doses = append(overview.Doses, d)
	}
	if err := doseRows.Err(); err != nil {
		return nil, fmt.Errorf("iterating doses: %w", err)
	}

	treatmentRows, err := r.pool.Query(ctx, `
		SELECT m.name, max(d.scheduled_at) AS ends_at
		FROM doses d
		JOIN medications m ON m.id = d.medication_id
		JOIN consultations c ON c.id = m.consultation_id
		WHERE `+where+` AND m.ended_at IS NULL
		GROUP BY m.id, m.name
		HAVING max(d.scheduled_at) > $2
		ORDER BY ends_at DESC, m.name ASC
	`, subject, now)
	if err != nil {
		return nil, fmt.Errorf("querying active treatments: %w", err)
	}
	defer treatmentRows.Close()

	for treatmentRows.Next() {
		var name string
		var endsAt time.Time
		if err := treatmentRows.Scan(&name, &endsAt); err != nil {
			return nil, fmt.Errorf("scanning active treatment: %w", err)
		}
		if overview.ActiveTreatment == nil {
			overview.ActiveTreatment = &ActiveTreatment{MedicationName: name, EndsAt: endsAt}
		} else {
			overview.ActiveTreatment.OtherCount++
		}
	}
	if err := treatmentRows.Err(); err != nil {
		return nil, fmt.Errorf("iterating active treatments: %w", err)
	}

	return overview, nil
}
