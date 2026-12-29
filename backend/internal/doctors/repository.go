package doctors

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
)

// Repository reads and writes the family's directory. Inside a transaction every statement runs on the tx, never on the pool.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository creates a doctors Repository.
func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

const doctorSelect = `
	SELECT d.id, d.name, COALESCE(d.specialty, ''), COALESCE(d.phone1, ''), COALESCE(d.phone1_label, ''), COALESCE(d.phone2, ''),
	       COALESCE(d.phone2_label, ''), COALESCE(d.place, ''), COALESCE(d.address, ''), COALESCE(d.maps_url, ''), COALESCE(d.note, ''),
	       COALESCE(c.first_name, ''), d.created_at, COALESCE(u.first_name, ''), d.updated_at
	FROM family_doctors d
	LEFT JOIN accounts c ON c.id = d.created_by_account_id
	LEFT JOIN accounts u ON u.id = d.updated_by_account_id`

func scan(row pgx.Row) (Doctor, error) {
	var d Doctor
	var p1, l1, p2, l2 string
	err := row.Scan(&d.ID, &d.Name, &d.Specialty, &p1, &l1, &p2, &l2, &d.Place, &d.Address, &d.MapsURL, &d.Note,
		&d.CreatedBy, &d.CreatedAt, &d.UpdatedBy, &d.UpdatedAt)
	d.Phones = phonesOf(p1, l1, p2, l2)
	return d, err
}

func phonesOf(p1, l1, p2, l2 string) []Phone {
	out := []Phone{}
	if p1 != "" {
		out = append(out, Phone{Number: p1, Label: l1})
	}
	if p2 != "" {
		out = append(out, Phone{Number: p2, Label: l2})
	}
	return out
}

// columns are the values stored for a doctor's phones: NULL for an empty one (the CHECKs keep a label with its number).
func phoneColumns(phones []Phone) (p1, l1, p2, l2 *string) {
	nullable := func(s string) *string {
		if s == "" {
			return nil
		}
		return &s
	}
	if len(phones) > 0 {
		p1, l1 = nullable(phones[0].Number), nullable(phones[0].Label)
	}
	if len(phones) > 1 {
		p2, l2 = nullable(phones[1].Number), nullable(phones[1].Label)
	}
	return
}

func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// List is the family's directory in alphabetical order (Sort), never by use.
func (r *Repository) List(ctx context.Context, ownerID uuid.UUID) ([]Doctor, error) {
	rows, err := r.pool.Query(ctx, doctorSelect+` WHERE d.account_id = $1`, ownerID)
	if err != nil {
		return nil, fmt.Errorf("listing the doctors: %w", err)
	}
	defer rows.Close()
	out := []Doctor{}
	for rows.Next() {
		d, err := scan(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning a doctor: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading the doctors: %w", err)
	}
	Sort(out)
	return out, nil
}

// Get is one doctor (ErrDoctorNotFound when it does not exist). The route's guard already decided who may read it.
func (r *Repository) Get(ctx context.Context, doctorID uuid.UUID) (Doctor, error) {
	return getFrom(ctx, r.pool, doctorID)
}

func getFrom(ctx context.Context, q Querier, doctorID uuid.UUID) (Doctor, error) {
	d, err := scan(q.QueryRow(ctx, doctorSelect+` WHERE d.id = $1`, doctorID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Doctor{}, ErrDoctorNotFound
	}
	if err != nil {
		return Doctor{}, fmt.Errorf("reading a doctor: %w", err)
	}
	return d, nil
}

// OwnerOf is the account whose directory the doctor belongs to.
func (r *Repository) OwnerOf(ctx context.Context, doctorID uuid.UUID) (uuid.UUID, error) {
	var owner uuid.UUID
	err := r.pool.QueryRow(ctx, `SELECT account_id FROM family_doctors WHERE id = $1`, doctorID).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrDoctorNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("reading the doctor's family: %w", err)
	}
	return owner, nil
}

// Create adds a doctor in one transaction with the owner's account row locked, so two people adding at once are checked one
// after the other against the cap (ErrLimit). The consultations and appointments it is asked to link are linked only if the
// actor may change them (Full), they are of this family and have no valid doctor yet; the others are left alone, without error.
// Linking is not editing: it never touches `edited_at`/`edited_by_account_id` (research R5).
func (r *Repository) Create(ctx context.Context, ownerID, actor uuid.UUID, in Input, linkConsultations, linkAppointments []uuid.UUID) (Doctor, Linked, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Doctor{}, Linked{}, fmt.Errorf("starting the transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var locked uuid.UUID
	// NO KEY: see supplement.lockRoutine (FOR UPDATE would deadlock with a write that names the account).
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts WHERE id = $1 FOR NO KEY UPDATE`, ownerID).Scan(&locked); err != nil {
		return Doctor{}, Linked{}, fmt.Errorf("locking the account: %w", err)
	}
	var kept int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM family_doctors WHERE account_id = $1`, ownerID).Scan(&kept); err != nil {
		return Doctor{}, Linked{}, fmt.Errorf("counting the doctors: %w", err)
	}
	if kept >= MaxDoctors {
		return Doctor{}, Linked{}, ErrLimit
	}
	id, err := insertDoctor(ctx, tx, ownerID, actor, in)
	if err != nil {
		return Doctor{}, Linked{}, err
	}
	linked, err := linkRows(ctx, tx, id, ownerID, actor, linkConsultations, linkAppointments)
	if err != nil {
		return Doctor{}, Linked{}, err
	}
	d, err := getFrom(ctx, tx, id)
	if err != nil {
		return Doctor{}, Linked{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Doctor{}, Linked{}, fmt.Errorf("committing: %w", err)
	}
	return d, linked, nil
}

func insertDoctor(ctx context.Context, tx pgx.Tx, ownerID, actor uuid.UUID, in Input) (uuid.UUID, error) {
	p1, l1, p2, l2 := phoneColumns(in.Phones)
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO family_doctors
			(account_id, name, specialty, phone1, phone1_label, phone2, phone2_label, place, address, maps_url, note, created_by_account_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
		ownerID, in.Name, nullable(in.Specialty), p1, l1, p2, l2, nullable(in.Place), nullable(in.Address), nullable(in.MapsURL),
		nullable(in.Note), actor).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("adding the doctor: %w", err)
	}
	return id, nil
}

// linkSQL links the rows of `table` (alias `alias`) the actor `$2` may change (level `level`, the access rule of the routes),
// that belong to the directory of `$3` and do not have a valid doctor. $1 is the doctor, $4 the candidate ids.
func linkSQL(table, alias, levelSQL string) string {
	return `
		UPDATE ` + table + ` AS ` + alias + `t SET doctor_id = $1 WHERE ` + alias + `t.id IN (
			SELECT ` + alias + `.id FROM ` + table + ` ` + alias + `
			JOIN accounts a ON a.id = $2
			LEFT JOIN children ch ON ch.id = ` + alias + `.child_id
			JOIN accounts owner ON owner.id = ` + alias + `.account_id
			LEFT JOIN family_members m ON m.account_id = a.id AND m.family_account_id = owner.id AND m.status = 'active'
			WHERE ` + alias + `.id = ANY($4)
			  AND ` + levelSQL + ` >= 2
			  AND ` + DirectoryAccountSQL(alias+".account_id") + ` = $3
			  AND NOT ` + ValidLinkSQL(alias) + `
		)
		-- Checked again on the row being updated: if another edit chose a valid doctor while this waited for the row, it stays.
		AND NOT ` + ValidLinkSQL(alias+`t`)
}

func linkRows(ctx context.Context, tx pgx.Tx, doctorID, ownerID, actor uuid.UUID, consultationIDs, appointmentIDs []uuid.UUID) (Linked, error) {
	var out Linked
	if len(consultationIDs) > 0 {
		tag, err := tx.Exec(ctx, linkSQL("consultations", "k", access.ConsultationLevelSQL()), doctorID, actor, ownerID, consultationIDs)
		if err != nil {
			return Linked{}, fmt.Errorf("linking the consultations: %w", err)
		}
		out.Consultations = int(tag.RowsAffected())
	}
	if len(appointmentIDs) > 0 {
		tag, err := tx.Exec(ctx, linkSQL("consultation_appointments", "ap", access.AppointmentLevelSQL()), doctorID, actor, ownerID, appointmentIDs)
		if err != nil {
			return Linked{}, fmt.Errorf("linking the appointments: %w", err)
		}
		out.Appointments = int(tag.RowsAffected())
	}
	return out, nil
}

// Update replaces a doctor's data and stamps who edited it and when. The names written in consultations and appointments are
// never rewritten: they are what was written then.
func (r *Repository) Update(ctx context.Context, doctorID, actor uuid.UUID, in Input) (Doctor, error) {
	p1, l1, p2, l2 := phoneColumns(in.Phones)
	tag, err := r.pool.Exec(ctx, `
		UPDATE family_doctors SET name = $2, specialty = $3, phone1 = $4, phone1_label = $5, phone2 = $6, phone2_label = $7,
			place = $8, address = $9, maps_url = $10, note = $11, updated_by_account_id = $12, updated_at = now()
		WHERE id = $1`,
		doctorID, in.Name, nullable(in.Specialty), p1, l1, p2, l2, nullable(in.Place), nullable(in.Address), nullable(in.MapsURL),
		nullable(in.Note), actor)
	if err != nil {
		return Doctor{}, fmt.Errorf("editing the doctor: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Doctor{}, ErrDoctorNotFound
	}
	return r.Get(ctx, doctorID)
}

// Delete removes a doctor for good. The consultations and appointments that linked it keep the name they wrote: the key sets
// their `doctor_id` to NULL.
func (r *Repository) Delete(ctx context.Context, doctorID uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM family_doctors WHERE id = $1`, doctorID)
	if err != nil {
		return fmt.Errorf("removing the doctor: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrDoctorNotFound
	}
	return nil
}
