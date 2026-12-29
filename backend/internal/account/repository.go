package account

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/deletionstate"
	"github.com/Ulisesgtz/medic-track/backend/internal/legal"
)

// Repository persists Account and Child records.
type Repository struct {
	pool *pgxpool.Pool
	// legal keeps the acceptances of the Terms and the privacy notice (specs/111): they are saved in the same transaction as
	// what they cover, and every account read says where the account stands.
	legal *legal.Repository
}

// NewRepository creates an account Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool, legal: legal.NewRepository(pool, legal.Embedded())}
}

// Create persists the account and, within the same transaction, any
// associated children (FR-010). It returns ErrEmailAlreadyExists if the
// email is already taken (FR-002).
//
// It records NO acceptance of the legal documents: it is only for the seeds of tests. A signup uses CreateAccepted.
func (r *Repository) Create(ctx context.Context, acc *Account) error {
	return r.create(ctx, acc, nil)
}

// CreateAccepted is Create plus the acceptance of those versions, all or nothing (specs/111, FR-007), and fills acc.Legal.
func (r *Repository) CreateAccepted(ctx context.Context, acc *Account, accepted legal.Versions) error {
	if err := r.create(ctx, acc, &accepted); err != nil {
		return err
	}
	return r.fillLegal(ctx, acc)
}

// fillLegal reads where the account stands about the legal documents.
func (r *Repository) fillLegal(ctx context.Context, acc *Account) error {
	var err error
	acc.Legal, err = r.legal.StateOf(ctx, acc.ID)
	return err
}

// recordAcceptance saves, in tx, the acceptance that comes with a signup; nil = none.
func (r *Repository) recordAcceptance(ctx context.Context, tx pgx.Tx, accountID uuid.UUID, accepted *legal.Versions) error {
	if accepted == nil {
		return nil
	}
	return r.legal.Insert(ctx, tx, accountID, *accepted)
}

func (r *Repository) create(ctx context.Context, acc *Account, accepted *legal.Versions) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning transaction: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // rollback is a no-op after a successful commit

	err = tx.QueryRow(ctx, `
		INSERT INTO accounts (first_name, last_name, email, country_code, state_code, plan, clerk_user_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, created_at
	`, acc.FirstName, acc.LastName, acc.Email, acc.CountryCode, acc.StateCode, acc.Plan, acc.ClerkUserID,
	).Scan(&acc.ID, &acc.CreatedAt)
	if err != nil {
		return mapInsertError(err, "inserting account")
	}

	for i := range acc.Children {
		child := &acc.Children[i]
		child.AccountID = acc.ID
		err = tx.QueryRow(ctx, `
			INSERT INTO children (account_id, first_name, last_name, birth_date, height, weight)
			VALUES ($1, $2, $3, $4, $5, $6)
			RETURNING id, created_at
		`, child.AccountID, child.FirstName, child.LastName, child.BirthDate, child.Height, child.Weight,
		).Scan(&child.ID, &child.CreatedAt)
		if err != nil {
			return mapInsertError(err, "inserting child")
		}
	}

	if err := r.recordAcceptance(ctx, tx, acc.ID, accepted); err != nil {
		return err
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing transaction: %w", err)
	}
	return nil
}

// mapInsertError translates Postgres constraint-violation error codes into
// domain errors the handler knows how to turn into a proper 4xx response,
// instead of letting them fall through to a generic wrapped error (which the
// handler maps to an opaque 500).
func mapInsertError(err error, context string) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505": // unique_violation
			// Two different UNIQUE constraints can fire this code on `accounts`
			// (email, clerk_user_id). A clerk_user_id collision means two
			// near-simultaneous requests for the same brand-new session both
			// passed CreateAccount's own GetByClerkUserID check: reported as
			// its own error (never as a duplicate email) so the service can
			// answer with the account the other request created.
			if strings.Contains(pgErr.ConstraintName, "clerk_user_id") {
				return ErrClerkUserAlreadyLinked
			}
			return ErrEmailAlreadyExists
		case "23514": // check_violation — e.g. the name-format/length CHECK constraints
			return ErrInvalidNameFormat
		}
	}
	return fmt.Errorf("%s: %w", context, err)
}

// GetByID retrieves an account and its children (ordered by creation, oldest
// first — spec.md's "mismo orden en que fueron dados de alta") by id. It
// returns ErrAccountNotFound if no account exists for that id
// (specs/003-home-listado-hijos FR-002).
func (r *Repository) GetByID(ctx context.Context, id uuid.UUID) (*Account, error) {
	acc := &Account{ID: id}
	err := r.pool.QueryRow(ctx, `
		SELECT first_name, last_name, email, country_code, state_code, plan, created_at, clerk_user_id, reminder_detail
		FROM accounts WHERE id = $1
	`, id).Scan(&acc.FirstName, &acc.LastName, &acc.Email, &acc.CountryCode, &acc.StateCode, &acc.Plan, &acc.CreatedAt, &acc.ClerkUserID, &acc.ReminderDetail)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAccountNotFound
		}
		return nil, fmt.Errorf("querying account: %w", err)
	}

	if acc.Children, acc.HiddenChildren, _, err = loadOwnChildren(ctx, r.pool, id); err != nil {
		return nil, err
	}

	// The answer to GET /accounts/{id}, the notice and the reminder settings is the same account as GET /accounts/me:
	// the client replaces what it has with it, so it must carry the shared children too (specs/032).
	if err := r.addSharedChildren(ctx, acc); err != nil {
		return nil, err
	}
	if err := r.addOwnSharing(ctx, acc); err != nil {
		return nil, err
	}
	if acc.DisclaimerAccepted, err = disclaimerAccepted(ctx, r.pool, id); err != nil {
		return nil, err
	}
	if acc.FirstUseGuide, err = r.FirstUseGuide(ctx, id); err != nil {
		return nil, err
	}
	if err := r.fillMerges(ctx, acc); err != nil {
		return nil, err
	}
	if err := r.fillLegal(ctx, acc); err != nil {
		return nil, err
	}
	return acc, nil
}

// AddChildIfUnderLimit atomically checks the account's current child count
// against the limit of its plan (ChildLimit, read under the same lock, so a plan
// change can't slip in between) and inserts input as a new child only if it's still under
// that limit — all inside one transaction that locks the account row with
// `FOR UPDATE`, so two concurrent calls for the same account can't both read
// "under the limit" and both insert (the TOCTOU race a separate
// count-then-insert would have). Returns ErrAccountNotFound if the account
// doesn't exist, or a *FreemiumLimitError if the account is already at
// limit.
func (r *Repository) AddChildIfUnderLimit(ctx context.Context, accountID uuid.UUID, input CreateChildInput) (*Account, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning transaction: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // rollback is a no-op after a successful commit

	acc := &Account{ID: accountID}
	err = tx.QueryRow(ctx, `
		SELECT first_name, last_name, email, country_code, state_code, plan, created_at, clerk_user_id, reminder_detail
		FROM accounts WHERE id = $1
		FOR UPDATE
	`, accountID).Scan(&acc.FirstName, &acc.LastName, &acc.Email, &acc.CountryCode, &acc.StateCode, &acc.Plan, &acc.CreatedAt, &acc.ClerkUserID, &acc.ReminderDetail)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAccountNotFound
		}
		return nil, fmt.Errorf("querying account: %w", err)
	}

	// The hidden children (specs/074) are not in the answer but still count for the limit of the plan.
	var total int
	if acc.Children, acc.HiddenChildren, total, err = loadOwnChildren(ctx, tx, accountID); err != nil {
		return nil, err
	}

	limit := ChildLimit(acc.Plan)
	if total >= limit {
		return nil, &FreemiumLimitError{Limit: limit, Received: total + 1}
	}

	child := Child{
		AccountID: accountID,
		FirstName: input.FirstName,
		LastName:  input.LastName,
		BirthDate: input.BirthDate,
		Height:    input.Height,
		Weight:    input.Weight,
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO children (account_id, first_name, last_name, birth_date, height, weight)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, created_at
	`, child.AccountID, child.FirstName, child.LastName, child.BirthDate, child.Height, child.Weight,
	).Scan(&child.ID, &child.CreatedAt)
	if err != nil {
		return nil, mapInsertError(err, "inserting child")
	}
	acc.Children = append(acc.Children, child)

	if acc.DisclaimerAccepted, err = disclaimerAccepted(ctx, tx, accountID); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing transaction: %w", err)
	}
	if acc.FirstUseGuide, err = r.FirstUseGuide(ctx, accountID); err != nil {
		return nil, err
	}
	if err := r.fillMerges(ctx, acc); err != nil {
		return nil, err
	}
	if err := r.fillLegal(ctx, acc); err != nil {
		return nil, err
	}
	return acc, nil
}

// GetByClerkUserID retrieves an account and its children by the Clerk user id
// it is linked to. Returns ErrAccountNotFound if no account has that
// clerk_user_id — the caller (Service.GetAccountByClerkUserID) is
// responsible for the email-based linking fallback (specs/008-autenticacion-cuenta,
// Historia 5), this method only ever looks at the direct link.
func (r *Repository) GetByClerkUserID(ctx context.Context, clerkUserID string) (*Account, error) {
	var id uuid.UUID
	acc := &Account{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, first_name, last_name, email, country_code, state_code, plan, created_at, clerk_user_id, reminder_detail,
		       `+deletionstate.ScheduledForSQL("accounts.id")+`
		FROM accounts WHERE clerk_user_id = $1
	`, clerkUserID).Scan(&id, &acc.FirstName, &acc.LastName, &acc.Email, &acc.CountryCode, &acc.StateCode, &acc.Plan, &acc.CreatedAt, &acc.ClerkUserID, &acc.ReminderDetail,
		&acc.DeletionScheduledFor)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAccountNotFound
		}
		return nil, fmt.Errorf("querying account by clerk_user_id: %w", err)
	}
	acc.ID = id

	if acc.Children, acc.HiddenChildren, _, err = loadOwnChildren(ctx, r.pool, id); err != nil {
		return nil, err
	}

	if err := r.addSharedChildren(ctx, acc); err != nil {
		return nil, err
	}
	if err := r.addOwnSharing(ctx, acc); err != nil {
		return nil, err
	}
	if acc.DisclaimerAccepted, err = disclaimerAccepted(ctx, r.pool, id); err != nil {
		return nil, err
	}
	if acc.FirstUseGuide, err = r.FirstUseGuide(ctx, id); err != nil {
		return nil, err
	}
	if err := r.fillMerges(ctx, acc); err != nil {
		return nil, err
	}
	if err := r.fillLegal(ctx, acc); err != nil {
		return nil, err
	}
	return acc, nil
}

// addSharedChildren fills Family and appends the children shared with the account (specs/032-compartir-con-familia): a
// Tutor or Caregiver gets every child of the family, a Child-role member only their own. They come after the account's
// own children, oldest first. Each carries the role and the plan of the family it belongs to.
func (r *Repository) addSharedChildren(ctx context.Context, acc *Account) error {
	var m FamilyMembership
	var childID *uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT m.role, m.family_account_id, o.first_name, o.plan, m.child_id, `+deletionstate.ScheduledForSQL("m.family_account_id")+`
		FROM family_members m JOIN accounts o ON o.id = m.family_account_id
		WHERE m.account_id = $1 AND m.status = 'active'
	`, acc.ID).Scan(&m.Role, &m.OwnerAccountID, &m.OwnerName, &m.OwnerPlan, &childID, &m.DeletionScheduledFor)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("querying the family membership: %w", err)
	}
	acc.Family = &m

	rows, err := r.pool.Query(ctx, `
		SELECT id, first_name, last_name, birth_date, height, weight, created_at, corrected_at,
		       (SELECT first_name FROM accounts WHERE id = corrected_by_account_id)
		FROM children WHERE account_id = $1 AND ($2::uuid IS NULL OR id = $2)
		ORDER BY created_at ASC
	`, m.OwnerAccountID, childID)
	if err != nil {
		return fmt.Errorf("querying the shared children: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		child := Child{AccountID: m.OwnerAccountID, Role: m.Role, Plan: m.OwnerPlan, ReadOnly: m.ReadOnly()}
		if err := rows.Scan(&child.ID, &child.FirstName, &child.LastName, &child.BirthDate, &child.Height, &child.Weight, &child.CreatedAt, &child.CorrectedAt, &child.CorrectedBy); err != nil {
			return fmt.Errorf("scanning a shared child: %w", err)
		}
		acc.Children = append(acc.Children, child)
	}
	return rows.Err()
}

// LinkByEmail links the oldest account that has no Clerk user yet and whose
// email matches (case-insensitively) to clerkUserID, for accounts created
// before authentication existed (specs/008-autenticacion-cuenta, Historia 5).
// It returns ErrAccountNotFound when there is nothing to link. The caller
// must only pass an email Clerk has verified: whoever controls that email
// takes over the account. A single UPDATE (row locked by the subselect) so two
// concurrent first-logins can't both claim the same account.
func (r *Repository) LinkByEmail(ctx context.Context, clerkUserID, email string) (*Account, error) {
	return r.linkByEmail(ctx, clerkUserID, email, nil)
}

// LinkByEmailAccepted is LinkByEmail for a signup that comes with the acceptance of the legal documents: linking and
// recording it happen together (specs/111).
func (r *Repository) LinkByEmailAccepted(ctx context.Context, clerkUserID, email string, accepted legal.Versions) (*Account, error) {
	return r.linkByEmail(ctx, clerkUserID, email, &accepted)
}

func (r *Repository) linkByEmail(ctx context.Context, clerkUserID, email string, accepted *legal.Versions) (*Account, error) {
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var id uuid.UUID
		err := tx.QueryRow(ctx, `
			UPDATE accounts SET clerk_user_id = $1
			WHERE id = (
				SELECT id FROM accounts
				WHERE clerk_user_id IS NULL AND lower(email) = lower($2)
				ORDER BY created_at ASC LIMIT 1
				FOR UPDATE
			)
			RETURNING id
		`, clerkUserID, email).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrAccountNotFound
		}
		if err != nil {
			return mapInsertError(err, "linking account by email")
		}
		return r.recordAcceptance(ctx, tx, id, accepted)
	})
	if err != nil {
		return nil, err
	}
	return r.GetByClerkUserID(ctx, clerkUserID)
}

// EmailExists reports whether an account with the given email already exists.
func (r *Repository) EmailExists(ctx context.Context, email string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM accounts WHERE email = $1)`, email).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("checking email existence: %w", err)
	}
	return exists, nil
}

// rowQuerier is what pgxpool.Pool and pgx.Tx have in common for a single-row query.
type rowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// disclaimerAccepted reports whether the account has acknowledged CurrentDisclaimerVersion.
func disclaimerAccepted(ctx context.Context, q rowQuerier, accountID uuid.UUID) (bool, error) {
	var accepted bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM disclaimer_acceptances WHERE account_id = $1 AND version = $2)
	`, accountID, CurrentDisclaimerVersion).Scan(&accepted)
	if err != nil {
		return false, fmt.Errorf("checking disclaimer acceptance: %w", err)
	}
	return accepted, nil
}

// AcceptDisclaimer records that the account acknowledged version of the notice and returns the
// record. It is idempotent: a second call for the same (account, version) inserts nothing and
// returns the original timestamp, so the audit trail keeps when it was first acknowledged.
// ErrAccountNotFound if the account doesn't exist.
func (r *Repository) AcceptDisclaimer(ctx context.Context, accountID uuid.UUID, version string) (*DisclaimerAcceptance, error) {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO disclaimer_acceptances (account_id, version) VALUES ($1, $2)
		ON CONFLICT (account_id, version) DO NOTHING
	`, accountID, version)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" { // foreign_key_violation: no such account
			return nil, ErrAccountNotFound
		}
		return nil, fmt.Errorf("recording disclaimer acceptance: %w", err)
	}

	acceptance := &DisclaimerAcceptance{AccountID: accountID.String(), Version: version}
	err = r.pool.QueryRow(ctx, `
		SELECT accepted_at FROM disclaimer_acceptances WHERE account_id = $1 AND version = $2
	`, accountID, version).Scan(&acceptance.AcceptedAt)
	if err != nil {
		return nil, fmt.Errorf("reading disclaimer acceptance: %w", err)
	}
	return acceptance, nil
}

// UpdateReminderDetail sets what the account's reminders show and returns the account. Returns
// ErrAccountNotFound if no account exists for id.
func (r *Repository) UpdateReminderDetail(ctx context.Context, id uuid.UUID, detail string) (*Account, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE accounts SET reminder_detail = $1 WHERE id = $2`, detail, id)
	if err != nil {
		return nil, fmt.Errorf("updating reminder detail: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrAccountNotFound
	}
	return r.GetByID(ctx, id)
}

// FirstUseGuide reads the state of the first-use guide: whether the account closed it and its oldest consultation
// (specs/071-primer-uso-guiado), in ONE query because every GET /accounts/me asks for it. The consultation is any of the
// account's, a child's or its own, «solo registro» included. An account that does not exist reads as "not closed, no
// consultation": callers that need the account check it first.
func (r *Repository) FirstUseGuide(ctx context.Context, accountID uuid.UUID) (FirstUseGuide, error) {
	var (
		guide  FirstUseGuide
		id     *uuid.UUID
		doctor *string
		child  *uuid.UUID
	)
	err := r.pool.QueryRow(ctx, `
		SELECT a.first_use_guide_dismissed_at IS NOT NULL, c.id, c.doctor_name, c.child_id
		FROM accounts a
		LEFT JOIN LATERAL (
			SELECT id, doctor_name, child_id FROM consultations
			WHERE account_id = a.id ORDER BY created_at, id LIMIT 1
		) c ON true
		WHERE a.id = $1
	`, accountID).Scan(&guide.Dismissed, &id, &doctor, &child)
	if errors.Is(err, pgx.ErrNoRows) {
		return guide, nil
	}
	if err != nil {
		return FirstUseGuide{}, fmt.Errorf("reading first-use guide: %w", err)
	}
	if id != nil {
		guide.FirstConsultation = &FirstConsultation{ID: *id, ChildID: child}
		if doctor != nil {
			guide.FirstConsultation.DoctorName = *doctor
		}
	}
	return guide, nil
}

// SetFirstUseGuideDismissed closes (now) or reopens (NULL) the first-use guide and returns its new state. Idempotent:
// closing a closed guide keeps the date it was closed. ErrAccountNotFound if the account does not exist.
func (r *Repository) SetFirstUseGuideDismissed(ctx context.Context, accountID uuid.UUID, dismissed bool) (FirstUseGuide, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE accounts
		SET first_use_guide_dismissed_at = CASE WHEN $2 THEN COALESCE(first_use_guide_dismissed_at, now()) ELSE NULL END
		WHERE id = $1
	`, accountID, dismissed)
	if err != nil {
		return FirstUseGuide{}, fmt.Errorf("updating first-use guide: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return FirstUseGuide{}, ErrAccountNotFound
	}
	return r.FirstUseGuide(ctx, accountID)
}
