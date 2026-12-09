package doctorlink

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/childhidden"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/deletionstate"
	"github.com/Ulisesgtz/medic-track/backend/internal/securetoken"
)

// PlanGate says whether the family that owns a child has the paid plan: it returns a *consultation.PlanLimitError{reason}
// when it doesn't. consultation.Repository is the implementation, so the rule lives in one place.
type PlanGate interface {
	RequirePaidIn(ctx context.Context, tx pgx.Tx, childID uuid.UUID, reason string) error
}

// Repository keeps the links in doctor_links.
type Repository struct {
	pool *pgxpool.Pool
	plan PlanGate
}

// NewRepository creates a Repository over the pool; plan decides who may make a link.
func NewRepository(pool *pgxpool.Pool, plan PlanGate) *Repository {
	return &Repository{pool: pool, plan: plan}
}

// linkColumns reads a link and the first name of whoever made it (alias l for the link, NULL if that account is gone).
const linkColumns = `l.id, l.child_id, l.sections, l.note, l.created_at, l.expires_at, l.last_opened_at, l.revoked_at,
	(SELECT a.first_name FROM accounts a WHERE a.id = l.created_by)`

func scanLink(row pgx.Row) (*Link, error) {
	var l Link
	var sections []string
	if err := row.Scan(&l.ID, &l.ChildID, &sections, &l.Note, &l.CreatedAt, &l.ExpiresAt, &l.LastOpenedAt, &l.RevokedAt, &l.CreatedBy); err != nil {
		return nil, err
	}
	l.Sections = toSections(sections)
	return &l, nil
}

func toSections(in []string) []Section {
	out := make([]Section, len(in))
	for i, s := range in {
		out[i] = Section(s)
	}
	return out
}

func fromSections(in []Section) []string {
	out := make([]string, len(in))
	for i, s := range in {
		out[i] = string(s)
	}
	return out
}

// inForce is the SQL condition of a link that works (alias l): not cut and not expired. The one definition of «vigente».
const inForce = `l.revoked_at IS NULL AND l.expires_at > now()`

// Create makes a link for the child in one transaction that locks the child's row, so simultaneous requests can't all take the
// last of the MaxActivePerChild places. The plan is checked first (a *consultation.PlanLimitError with reason doctor_link). It
// returns the link and its identifier, which exists in the clear only here: the database keeps its SHA-256.
func (r *Repository) Create(ctx context.Context, childID, actor uuid.UUID, sections []Section, validity Validity, note *string) (*Link, string, error) {
	token, hash, err := securetoken.NewToken()
	if err != nil {
		return nil, "", err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, "", fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	accountID, err := r.lockChildAndCheckRoom(ctx, tx, childID)
	if err != nil {
		return nil, "", err
	}

	link, err := scanLink(tx.QueryRow(ctx, `
		WITH l AS (
			INSERT INTO doctor_links (child_id, account_id, token_hash, sections, note, expires_at, created_by)
			VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6), $7)
			RETURNING *)
		SELECT `+linkColumns+` FROM l`, childID, accountID, hash, fromSections(sections), note, validity.Duration().Seconds(), actor))
	if err != nil {
		return nil, "", fmt.Errorf("saving the link: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, "", fmt.Errorf("committing the link: %w", err)
	}
	return link, token, nil
}

// lockChildAndCheckRoom locks the child's row, checks the family's plan and that the child has a place left for another link in
// force. It returns the account that owns the child.
func (r *Repository) lockChildAndCheckRoom(ctx context.Context, tx pgx.Tx, childID uuid.UUID) (uuid.UUID, error) {
	var accountID uuid.UUID
	err := tx.QueryRow(ctx, `SELECT account_id FROM children WHERE id = $1 FOR UPDATE`, childID).Scan(&accountID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("locking the child: %w", err)
	}
	if err := r.plan.RequirePaidIn(ctx, tx, childID, consultation.PlanLimitDoctorLink); err != nil {
		return uuid.Nil, err
	}
	var inForceNow int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM doctor_links l WHERE l.child_id = $1 AND `+inForce, childID).Scan(&inForceNow); err != nil {
		return uuid.Nil, fmt.Errorf("counting the links in force: %w", err)
	}
	if inForceNow >= MaxActivePerChild {
		return uuid.Nil, ErrLimit
	}
	return accountID, nil
}

// previousWindow is how far back the list shows links that ended.
const previousWindow = "90 days"

// List is the family's list for the child: the links in force, newest first, and those that ended in the last 90 days, the
// latest end first.
func (r *Repository) List(ctx context.Context, childID uuid.UUID) (*Listing, error) {
	active, err := r.query(ctx, childID, inForce, `l.created_at DESC`)
	if err != nil {
		return nil, err
	}
	previous, err := r.query(ctx, childID,
		`NOT (`+inForce+`) AND coalesce(l.revoked_at, l.expires_at) > now() - interval '`+previousWindow+`'`,
		`coalesce(l.revoked_at, l.expires_at) DESC`)
	if err != nil {
		return nil, err
	}
	return &Listing{Active: active, Previous: previous}, nil
}

// query reads the child's links meeting a fixed SQL condition, in a fixed order (both constants of this package, never input).
func (r *Repository) query(ctx context.Context, childID uuid.UUID, where, order string) ([]Link, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+linkColumns+` FROM doctor_links l WHERE l.child_id = $1 AND `+where+` ORDER BY `+order, childID)
	if err != nil {
		return nil, fmt.Errorf("listing the links: %w", err)
	}
	defer rows.Close()
	links := []Link{}
	for rows.Next() {
		l, err := scanLink(rows)
		if err != nil {
			return nil, fmt.Errorf("reading a link: %w", err)
		}
		links = append(links, *l)
	}
	return links, rows.Err()
}

// Revoke cuts the child's link. A link of another child is ErrNotFound; one already cut is returned as it is (cutting twice is
// cutting once); one that expired is ErrEnded.
func (r *Repository) Revoke(ctx context.Context, childID, linkID, actor uuid.UUID) (*Link, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var revoked bool
	var expired bool
	err = tx.QueryRow(ctx, `SELECT revoked_at IS NOT NULL, expires_at <= now() FROM doctor_links WHERE id = $1 AND child_id = $2 FOR UPDATE`,
		linkID, childID).Scan(&revoked, &expired)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("locking the link: %w", err)
	}
	if !revoked {
		if expired {
			return nil, ErrEnded
		}
		if _, err := tx.Exec(ctx, `UPDATE doctor_links SET revoked_at = now(), revoked_by = $2 WHERE id = $1`, linkID, actor); err != nil {
			return nil, fmt.Errorf("cutting the link: %w", err)
		}
	}
	link, err := scanLink(tx.QueryRow(ctx, `SELECT `+linkColumns+` FROM doctor_links l WHERE l.id = $1`, linkID))
	if err != nil {
		return nil, fmt.Errorf("reading the link: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the cut: %w", err)
	}
	return link, nil
}

// Open is what a doctor's link gives, in ONE statement: the link must be in force, its child not hidden (specs/074), its owner
// account not scheduled for deletion (specs/070) and the family on the paid plan (the same rule as Create). If all hold it stamps
// last_opened_at and returns what the link shows; for any failure it returns the one ErrUnavailable, so the holder can't tell the
// reasons apart. Nothing about the person who opened it is stored (no address, no browser).
func (r *Repository) Open(ctx context.Context, tokenHash []byte) (*Opened, error) {
	var o Opened
	var sections []string
	err := r.pool.QueryRow(ctx, `
		UPDATE doctor_links l SET last_opened_at = now()
		FROM children c JOIN accounts a ON a.id = c.account_id
		WHERE l.token_hash = $1 AND c.id = l.child_id AND `+inForce+`
		  AND a.plan::text = 'paid'
		  AND NOT (`+childhidden.HiddenSQL("c")+`)
		  AND NOT `+deletionstate.PendingAccountSQL("c.account_id")+`
		RETURNING l.child_id, l.sections, l.expires_at`, tokenHash).Scan(&o.ChildID, &sections, &o.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUnavailable
	}
	if err != nil {
		return nil, fmt.Errorf("opening the link: %w", err)
	}
	o.Sections = toSections(sections)
	return &o, nil
}
