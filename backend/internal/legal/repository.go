package legal

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Status is where an account stands about the legal documents (data-model.md, «Estado de una cuenta»).
type Status string

const (
	StatusNever    Status = "never"
	StatusOutdated Status = "outdated"
	StatusAccepted Status = "accepted"
)

// Record is one acceptance.
type Record struct {
	Versions
	AcceptedAt time.Time
}

// State is what an account accepted and what changed since. Accepted is the last acceptance, nil with StatusNever. Changes
// are, with StatusOutdated, everything since that acceptance; with StatusAccepted, the later minor ones not closed yet.
type State struct {
	Status   Status
	Accepted *Record
	Changes  []Change
}

// Repository keeps the acceptances. Rows are only added: the one way out is deleting the account.
type Repository struct {
	pool    *pgxpool.Pool
	catalog *Catalog
}

// NewRepository creates a Repository that judges what is kept against catalog.
func NewRepository(pool *pgxpool.Pool, catalog *Catalog) *Repository {
	return &Repository{pool: pool, catalog: catalog}
}

// Catalog is the versions this repository judges against.
func (r *Repository) Catalog() *Catalog { return r.catalog }

// Insert records, inside the caller's transaction, that the account accepted those versions. Repeating it keeps the first date.
func (r *Repository) Insert(ctx context.Context, tx pgx.Tx, accountID uuid.UUID, v Versions) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO legal_acceptances (account_id, terms_version, privacy_version, consent_version)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT DO NOTHING
	`, accountID, v.Terms, v.Privacy, v.Consent)
	if err != nil {
		return fmt.Errorf("inserting the legal acceptance: %w", err)
	}
	return nil
}

// Accept records the acceptance in a transaction of its own.
func (r *Repository) Accept(ctx context.Context, accountID uuid.UUID, v Versions) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error { return r.Insert(ctx, tx, accountID, v) })
}

// PendingForClerkUser says whether the account of that session still has to accept; a session without an account has
// nothing pending. One query: it runs on every request with a session. An account that never accepted comes as one row
// of empty versions, which satisfy nothing.
func (r *Repository) PendingForClerkUser(ctx context.Context, clerkUserID string) (bool, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(l.terms_version, ''), COALESCE(l.privacy_version, ''), COALESCE(l.consent_version, '')
		FROM accounts a LEFT JOIN legal_acceptances l ON l.account_id = a.id
		WHERE a.clerk_user_id = $1
	`, clerkUserID)
	if err != nil {
		return false, fmt.Errorf("querying the session's legal acceptances: %w", err)
	}
	records, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Record, error) {
		var rec Record
		err := row.Scan(&rec.Terms, &rec.Privacy, &rec.Consent)
		return rec, err
	})
	if err != nil {
		return false, fmt.Errorf("reading the session's legal acceptances: %w", err)
	}
	return len(records) > 0 && !r.enough(records), nil
}

// acceptances reads what the account accepted, oldest first (by the unique index, which starts with the account).
func (r *Repository) acceptances(ctx context.Context, accountID uuid.UUID) ([]Record, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT terms_version, privacy_version, consent_version, accepted_at
		FROM legal_acceptances WHERE account_id = $1 ORDER BY accepted_at
	`, accountID)
	if err != nil {
		return nil, fmt.Errorf("querying the legal acceptances: %w", err)
	}
	records, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Record, error) {
		var rec Record
		err := row.Scan(&rec.Terms, &rec.Privacy, &rec.Consent, &rec.AcceptedAt)
		return rec, err
	})
	if err != nil {
		return nil, fmt.Errorf("reading the legal acceptances: %w", err)
	}
	return records, nil
}

// enough says whether any of the acceptances is still valid; the rule is the catalog's alone.
func (r *Repository) enough(records []Record) bool {
	return slices.ContainsFunc(records, func(rec Record) bool { return r.catalog.Satisfies(rec.Versions) })
}

// Pending says whether the account still has to accept.
func (r *Repository) Pending(ctx context.Context, accountID uuid.UUID) (bool, error) {
	records, err := r.acceptances(ctx, accountID)
	if err != nil {
		return false, err
	}
	return !r.enough(records), nil
}

// StateOf is the state of the account.
func (r *Repository) StateOf(ctx context.Context, accountID uuid.UUID) (State, error) {
	records, err := r.acceptances(ctx, accountID)
	if err != nil {
		return State{}, err
	}
	if len(records) == 0 {
		return State{Status: StatusNever, Changes: []Change{}}, nil
	}
	last := records[len(records)-1]
	state := State{Status: StatusOutdated, Accepted: &last, Changes: r.catalog.Changes(last.Versions)}
	if !r.enough(records) {
		return state, nil
	}
	state.Status = StatusAccepted
	if state.Changes, err = r.unseen(ctx, accountID, state.Changes); err != nil {
		return State{}, err
	}
	return state, nil
}

// unseen leaves of the changes those published after the notice the person closed, if they closed one.
func (r *Repository) unseen(ctx context.Context, accountID uuid.UUID, changes []Change) ([]Change, error) {
	if len(changes) == 0 {
		return changes, nil
	}
	var seen *string
	err := r.pool.QueryRow(ctx, `SELECT legal_notice_seen FROM accounts WHERE id = $1`, accountID).Scan(&seen)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("querying the closed legal notice: %w", err)
	}
	if seen == nil {
		return changes, nil
	}
	newer := r.catalog.Changes(parseNoticeSet(*seen))
	return slices.DeleteFunc(changes, func(c Change) bool { return !slices.Contains(newer, c) }), nil
}

// A set of versions as kept in accounts.legal_notice_seen.
func noticeSet(v Versions) string { return strings.Join([]string{v.Terms, v.Privacy, v.Consent}, "/") }

func parseNoticeSet(s string) Versions {
	terms, rest, _ := strings.Cut(s, "/")
	privacy, consent, _ := strings.Cut(rest, "/")
	return Versions{Terms: terms, Privacy: privacy, Consent: consent}
}

// SetNoticeSeen keeps that the account closed the notice of the versions in force. Idempotent; it is not evidence.
func (r *Repository) SetNoticeSeen(ctx context.Context, accountID uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `UPDATE accounts SET legal_notice_seen = $2 WHERE id = $1`, accountID, noticeSet(r.catalog.Current()))
	if err != nil {
		return fmt.Errorf("saving the closed legal notice: %w", err)
	}
	return nil
}
