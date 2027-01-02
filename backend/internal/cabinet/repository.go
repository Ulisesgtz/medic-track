package cabinet

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// Repository reads and writes the medicine cabinet. Inside a transaction every statement runs on the tx, never on the pool.
type Repository struct {
	pool *pgxpool.Pool
	// photos keeps the photos in the bucket (specs/084); nil keeps them in the database.
	photos *photos.Service
}

// NewRepository creates a cabinet Repository.
func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

// WithPhotos makes the photos go to the bucket when it is configured, and be read from it (specs/084).
func (r *Repository) WithPhotos(p *photos.Service) *Repository {
	r.photos = p
	return r
}

// fold lower-cases a SQL text and drops its Spanish accents, so the list is alphabetical whatever was typed («Ácido» with the A).
// The upper-case ones are listed too because lower() depends on the database locale.
func fold(expr string) string {
	return "translate(lower(" + expr + "), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')"
}

var itemSelect = `
	SELECT i.id, i.name, i.strength, i.quantity, i.unit, i.expires_year, i.expires_month, i.expires_day, i.note,
	       ` + photos.HasCabinetPhotoSQL("i") + `, COALESCE(c.first_name, ''), i.created_at, u.first_name, i.updated_at
	FROM medicine_cabinet_items i
	LEFT JOIN accounts c ON c.id = i.created_by_account_id
	LEFT JOIN accounts u ON u.id = i.updated_by_account_id`

func scan(row pgx.Row) (Item, error) {
	var it Item
	var year, month, day *int
	err := row.Scan(&it.ID, &it.Name, &it.Strength, &it.Quantity, &it.Unit, &year, &month, &day,
		&it.Note, &it.HasPhoto, &it.CreatedBy, &it.CreatedAt, &it.UpdatedBy, &it.UpdatedAt)
	// The table keeps month and year together (medicine_cabinet_items_expiry_together).
	if year != nil && month != nil {
		it.Expires = &Expires{Year: *year, Month: *month, Day: day}
	}
	return it, err
}

// expiresColumns are what a row stores for the expiry date: every column NULL when it was left empty.
func expiresColumns(e *Expires) (year, month, day *int) {
	if e == nil {
		return nil, nil, nil
	}
	return &e.Year, &e.Month, e.Day
}

// List is the family's cabinet, alphabetical by name — never by the expiry date.
func (r *Repository) List(ctx context.Context, accountID uuid.UUID) ([]Item, error) {
	rows, err := r.pool.Query(ctx, itemSelect+` WHERE i.account_id = $1 ORDER BY `+fold("i.name")+`, i.id`, accountID)
	if err != nil {
		return nil, fmt.Errorf("listing the cabinet: %w", err)
	}
	defer rows.Close()
	out := []Item{}
	for rows.Next() {
		it, err := scan(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning a medicine: %w", err)
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

// Get is one medicine of the family's cabinet (ErrItemNotFound for one of another family).
func (r *Repository) Get(ctx context.Context, accountID, itemID uuid.UUID) (Item, error) {
	it, err := scan(r.pool.QueryRow(ctx, itemSelect+` WHERE i.account_id = $1 AND i.id = $2`, accountID, itemID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Item{}, ErrItemNotFound
	}
	if err != nil {
		return Item{}, fmt.Errorf("reading a medicine: %w", err)
	}
	return it, nil
}

// PaidPlan says whether the family owner is on the paid plan (what adding asks).
func (r *Repository) PaidPlan(ctx context.Context, accountID uuid.UUID) (bool, error) {
	var paid bool
	err := r.pool.QueryRow(ctx, `SELECT plan = 'paid' FROM accounts WHERE id = $1`, accountID).Scan(&paid)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("reading the plan: %w", err)
	}
	return paid, nil
}

// checkRoom is what adding asks: the paid plan (ErrPlanRequired) and a place under the cap (ErrLimit).
func checkRoom(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, accountID uuid.UUID, paid bool) error {
	if !paid {
		return ErrPlanRequired
	}
	var kept int
	if err := q.QueryRow(ctx, `SELECT count(*) FROM medicine_cabinet_items WHERE account_id = $1`, accountID).Scan(&kept); err != nil {
		return fmt.Errorf("counting the cabinet: %w", err)
	}
	if kept >= MaxItems {
		return ErrLimit
	}
	return nil
}

// askRoom is checkRoom outside a transaction, to ask before the bucket is used.
func (r *Repository) askRoom(ctx context.Context, accountID uuid.UUID) error {
	paid, err := r.PaidPlan(ctx, accountID)
	if err != nil {
		return err
	}
	return checkRoom(ctx, r.pool, accountID, paid)
}

// Create adds a medicine. One transaction with the owner's account row locked, so two people adding at once are checked one
// after the other: the paid plan (ErrPlanRequired) and the cap (ErrLimit).
func (r *Repository) Create(ctx context.Context, accountID, actor uuid.UUID, in Input, photo Photo) (uuid.UUID, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("starting the transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var plan string
	if err := tx.QueryRow(ctx, `SELECT plan FROM accounts WHERE id = $1 FOR UPDATE`, accountID).Scan(&plan); err != nil {
		return uuid.Nil, fmt.Errorf("locking the account: %w", err)
	}
	if err := checkRoom(ctx, tx, accountID, plan == "paid"); err != nil {
		return uuid.Nil, err
	}
	var id uuid.UUID
	bytes, object, size, kind := photo.columns()
	year, month, day := expiresColumns(in.Expires)
	if err := tx.QueryRow(ctx, `
		INSERT INTO medicine_cabinet_items
			(account_id, name, strength, quantity, unit, expires_year, expires_month, expires_day, note, photo, created_by_account_id,
			 photo_object, photo_size, photo_type)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
		accountID, in.Name, in.Strength, in.Quantity, in.Unit, year, month, day, in.Note, bytes, actor,
		object, size, kind,
	).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("adding the medicine: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("committing: %w", err)
	}
	return id, nil
}

// Photo is a photo ready to save: its bytes (the database keeps them) or, when the bucket holds photos, where it already is.
type Photo struct {
	Bytes []byte
	Ref   *photos.Ref
}

// columns are what a row stores for the photo: either the bytes (NULL when there is none) or the reference with an empty
// `photo`, never both (the table's CHECK).
func (p Photo) columns() (bytes []byte, object *string, size *int, kind *string) {
	if p.Ref != nil {
		return nil, &p.Ref.Object, &p.Ref.Size, &p.Ref.Type
	}
	if len(p.Bytes) == 0 {
		return nil, nil, nil, nil
	}
	return p.Bytes, nil, nil, nil
}

// PhotoChange says what an edit does with the photo.
type PhotoChange struct {
	Keep   bool
	Remove bool
	Photo  Photo
}

// Update replaces a medicine's data and stamps who edited it and when. Any plan: correcting is never charged (Principio IV).
// A removed or replaced photo that lived in the bucket goes to the queue of deletions in the same transaction.
func (r *Repository) Update(ctx context.Context, accountID, itemID, actor uuid.UUID, in Input, photo PhotoChange) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("starting the transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var oldObject *string
	if err := tx.QueryRow(ctx, `SELECT photo_object FROM medicine_cabinet_items WHERE account_id = $1 AND id = $2 FOR UPDATE`,
		accountID, itemID).Scan(&oldObject); errors.Is(err, pgx.ErrNoRows) {
		return ErrItemNotFound
	} else if err != nil {
		return fmt.Errorf("locking the medicine: %w", err)
	}

	set := `photo, photo_object = photo_object, photo_size = photo_size, photo_type = photo_type`
	year, month, day := expiresColumns(in.Expires)
	args := []any{accountID, itemID, in.Name, in.Strength, in.Quantity, in.Unit, year, month, day, in.Note, actor}
	if !photo.Keep {
		bytes, object, size, kind := photo.Photo.columns() // Remove has none: every column NULL
		if photo.Remove {
			bytes, object, size, kind = nil, nil, nil, nil
		}
		set = `$12, photo_object = $13, photo_size = $14, photo_type = $15`
		args = append(args, bytes, object, size, kind)
		if oldObject != nil {
			if err := photos.Enqueue(ctx, tx, *oldObject); err != nil {
				return fmt.Errorf("queuing the replaced photo: %w", err)
			}
		}
	}
	if _, err := tx.Exec(ctx, `
		UPDATE medicine_cabinet_items SET name = $3, strength = $4, quantity = $5, unit = $6, expires_year = $7, expires_month = $8,
			expires_day = $9, note = $10, photo = `+set+`, updated_by_account_id = $11, updated_at = now()
		WHERE account_id = $1 AND id = $2`, args...); err != nil {
		return fmt.Errorf("editing the medicine: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the edit: %w", err)
	}
	return nil
}

// Delete removes a medicine and its photo for good. Any plan. Its object goes to the queue of deletions in the same transaction.
func (r *Repository) Delete(ctx context.Context, accountID, itemID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("starting the transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var object *string
	err = tx.QueryRow(ctx, `DELETE FROM medicine_cabinet_items WHERE account_id = $1 AND id = $2 RETURNING photo_object`, accountID, itemID).Scan(&object)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrItemNotFound
	}
	if err != nil {
		return fmt.Errorf("removing the medicine: %w", err)
	}
	if object != nil {
		if err := photos.Enqueue(ctx, tx, *object); err != nil {
			return fmt.Errorf("queuing the photo's object: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the removal: %w", err)
	}
	return nil
}

// Photo is the image of a medicine (ErrItemNotFound when it has none; photos.ErrStorageUnavailable when it lives in the bucket
// and the bucket does not answer).
func (r *Repository) Photo(ctx context.Context, accountID, itemID uuid.UUID) ([]byte, error) {
	var photo []byte
	var object, kind *string
	var size *int
	err := r.pool.QueryRow(ctx, `SELECT photo, photo_object, photo_size, photo_type FROM medicine_cabinet_items WHERE account_id = $1 AND id = $2`,
		accountID, itemID).Scan(&photo, &object, &size, &kind)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrItemNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the photo: %w", err)
	}
	if object != nil && size != nil && kind != nil {
		return r.photos.Load(ctx, photos.Ref{Object: *object, Size: *size, Type: *kind})
	}
	if photo == nil {
		return nil, ErrItemNotFound
	}
	return photo, nil
}
