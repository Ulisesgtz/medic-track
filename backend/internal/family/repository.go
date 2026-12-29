package family

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/mailer"
)

// planPaid is the value of accounts.plan that lets a family invite and accept (the table is read directly, as
// internal/consultation does, so this package doesn't import internal/account).
const planPaid = "paid"

// Repository stores the family's people and invitations.
type Repository struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

// NewRepository creates a Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool, now: time.Now}
}

// normalizeEmail is how e-mails are compared and stored: trimmed and lower case.
func normalizeEmail(email string) string { return strings.ToLower(strings.TrimSpace(email)) }

// AccountIDByClerk is the account of a Clerk session; ErrAccountRequired if the person has none yet.
func (r *Repository) AccountIDByClerk(ctx context.Context, clerkUserID string) (uuid.UUID, error) {
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `SELECT id FROM accounts WHERE clerk_user_id = $1`, clerkUserID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrAccountRequired
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("finding the account of the session: %w", err)
	}
	return id, nil
}

// FamilyOf is the family an account belongs to: the owner account and the role. An account with no active membership is the
// owner of its own family (role "owner").
func (r *Repository) FamilyOf(ctx context.Context, accountID uuid.UUID) (ownerID uuid.UUID, role string, err error) {
	err = r.pool.QueryRow(ctx, `SELECT family_account_id, role FROM family_members WHERE account_id = $1 AND status = 'active'`, accountID).Scan(&ownerID, &role)
	if errors.Is(err, pgx.ErrNoRows) {
		return accountID, "owner", nil
	}
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("finding the family: %w", err)
	}
	return ownerID, role, nil
}

// Owner is the first name and plan of a family's owner account.
func (r *Repository) Owner(ctx context.Context, ownerID uuid.UUID) (name, plan string, err error) {
	err = r.pool.QueryRow(ctx, `SELECT first_name, plan::text FROM accounts WHERE id = $1`, ownerID).Scan(&name, &plan)
	if err != nil {
		return "", "", fmt.Errorf("reading the owner: %w", err)
	}
	return name, plan, nil
}

// ListMembers is the active people of the family, oldest first.
func (r *Repository) ListMembers(ctx context.Context, familyID uuid.UUID) ([]Member, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT m.id, m.account_id, a.first_name, m.role, m.child_id, m.accepted_at
		FROM family_members m JOIN accounts a ON a.id = m.account_id
		WHERE m.family_account_id = $1 AND m.status = 'active'
		ORDER BY m.accepted_at, m.id
	`, familyID)
	if err != nil {
		return nil, fmt.Errorf("listing the members: %w", err)
	}
	defer rows.Close()
	members := []Member{}
	for rows.Next() {
		var m Member
		var role string
		if err := rows.Scan(&m.ID, &m.AccountID, &m.Name, &role, &m.ChildID, &m.Since); err != nil {
			return nil, fmt.Errorf("scanning a member: %w", err)
		}
		m.Role = Role(role)
		members = append(members, m)
	}
	return members, rows.Err()
}

const invitationColumns = `i.id, i.family_account_id, i.email, i.role, i.child_id,
	CASE WHEN i.status = 'pending' AND i.expires_at < now() THEN 'expired' ELSE i.status END, i.expires_at, i.created_at,
	i.email_status, i.email_status_at, i.email_sends_count`

func scanInvitation(row pgx.Row) (Invitation, error) {
	var inv Invitation
	var role, status, emailStatus string
	if err := row.Scan(&inv.ID, &inv.FamilyAccountID, &inv.Email, &role, &inv.ChildID, &status, &inv.ExpiresAt, &inv.CreatedAt, &emailStatus, &inv.EmailStatusAt, &inv.EmailSends); err != nil {
		return Invitation{}, err
	}
	inv.Role, inv.Status, inv.EmailStatus = Role(role), InvitationStatus(status), EmailStatus(emailStatus)
	return inv, nil
}

// ListInvitations is the family's invitations still waiting (pending, or pending and past their date: "expired"), newest first.
func (r *Repository) ListInvitations(ctx context.Context, familyID uuid.UUID) ([]Invitation, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT `+invitationColumns+`
		FROM family_invitations i
		WHERE i.family_account_id = $1 AND i.status = 'pending'
		ORDER BY i.created_at DESC, i.id
	`, familyID)
	if err != nil {
		return nil, fmt.Errorf("listing the invitations: %w", err)
	}
	defer rows.Close()
	invitations := []Invitation{}
	for rows.Next() {
		inv, err := scanInvitation(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning an invitation: %w", err)
		}
		invitations = append(invitations, inv)
	}
	return invitations, rows.Err()
}

// lockOwner takes the owner account's row (so the requests of one family are handled one after the other, as in the child
// limit) and returns its plan. FOR NO KEY UPDATE, here and in lockAccounts: see supplement.lockRoutine. The order is always
// accounts first and then the invitation (Create, Resend and Accept).
func lockOwner(ctx context.Context, tx pgx.Tx, ownerID uuid.UUID) (string, error) {
	var plan string
	err := tx.QueryRow(ctx, `SELECT plan::text FROM accounts WHERE id = $1 FOR NO KEY UPDATE`, ownerID).Scan(&plan)
	if err != nil {
		return "", fmt.Errorf("locking the owner: %w", err)
	}
	return plan, nil
}

// lockAccounts takes the rows of several accounts in ONE statement ordered by id, so two requests that need the same pair
// (two owners accepting each other's invitations) always queue in the same order and never deadlock (specs/096 research R3).
// It returns the plan of each.
func lockAccounts(ctx context.Context, tx pgx.Tx, ids ...uuid.UUID) (map[uuid.UUID]string, error) {
	rows, err := tx.Query(ctx, `SELECT id, plan::text FROM accounts WHERE id = ANY($1) ORDER BY id FOR NO KEY UPDATE`, ids)
	if err != nil {
		return nil, fmt.Errorf("locking the accounts: %w", err)
	}
	defer rows.Close()
	plans := make(map[uuid.UUID]string, len(ids))
	for rows.Next() {
		var id uuid.UUID
		var plan string
		if err := rows.Scan(&id, &plan); err != nil {
			return nil, fmt.Errorf("reading a locked account: %w", err)
		}
		plans[id] = plan
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("locking the accounts: %w", err)
	}
	return plans, nil
}

// ownerHasGuestsSQL is the ONE definition of «this account's family has somebody in it»: an active person or a pending
// invitation that hasn't expired (the same ones that hold a place, see placesTaken). $1 is the account.
const ownerHasGuestsSQL = `
	SELECT EXISTS (SELECT 1 FROM family_members WHERE family_account_id = $1 AND status = 'active')
	    OR EXISTS (SELECT 1 FROM family_invitations WHERE family_account_id = $1 AND status = 'pending' AND expires_at >= now())`

// rowQuerier is what the pool and a transaction share.
type rowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func ownerHasGuests(ctx context.Context, q rowQuerier, accountID uuid.UUID) (bool, error) {
	var has bool
	if err := q.QueryRow(ctx, ownerHasGuestsSQL, accountID).Scan(&has); err != nil {
		return false, fmt.Errorf("checking the family's people: %w", err)
	}
	return has, nil
}

// OwnerHasGuests tells whether the account's own family has active people or pending invitations. It locks nothing: it is
// what the invitation's preview shows; Accept asks the same question under its locks.
func (r *Repository) OwnerHasGuests(ctx context.Context, accountID uuid.UUID) (bool, error) {
	return ownerHasGuests(ctx, r.pool, accountID)
}

// placesTaken counts the owner, the active people and the pending invitations that haven't expired (they hold a place),
// leaving out one invitation (the one being resent or accepted).
func placesTaken(ctx context.Context, tx pgx.Tx, familyID, exceptInvitation uuid.UUID) (int, error) {
	var n int
	err := tx.QueryRow(ctx, `
		SELECT 1
		     + (SELECT count(*) FROM family_members WHERE family_account_id = $1 AND status = 'active')
		     + (SELECT count(*) FROM family_invitations WHERE family_account_id = $1 AND status = 'pending' AND expires_at >= now() AND id <> $2)
	`, familyID, exceptInvitation).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("counting the family: %w", err)
	}
	return n, nil
}

// EmailRequest says whether an e-mail is asked for the invitation being created or resent, and the limits of the day (specs/040
// research R3). The zero value asks for nothing: the invitation's e-mail state is 'none'.
type EmailRequest struct {
	Enabled                  bool
	PerInvitation, PerFamily int
}

// emailPlan is what the transaction decides about the e-mail: the state, and the day and count to store.
type emailPlan struct {
	status EmailStatus
	day    *time.Time
	count  int
}

// planEmail decides, with the owner row locked: no e-mail asked → 'none'; asked but this invitation or this family is at its limit
// today → 'failed' (the link can still be copied) and the count stays; otherwise 'sending' and the count grows. A day other than
// the one stored starts the invitation's count again.
func (r *Repository) planEmail(ctx context.Context, tx pgx.Tx, familyID uuid.UUID, req EmailRequest, storedDay *time.Time, storedCount int) (emailPlan, error) {
	today := mailer.DayOf(r.now())
	if storedDay == nil || !storedDay.Equal(today) {
		storedDay, storedCount = nil, 0
	}
	keep := emailPlan{day: storedDay, count: storedCount}
	if !req.Enabled {
		keep.status = EmailNone
		return keep, nil
	}
	var familyToday int
	if err := tx.QueryRow(ctx, `SELECT coalesce(sum(email_sends_count), 0) FROM family_invitations WHERE family_account_id = $1 AND email_sends_day = $2`, familyID, today).Scan(&familyToday); err != nil {
		return emailPlan{}, fmt.Errorf("counting the e-mails of the family: %w", err)
	}
	if storedCount >= req.PerInvitation || familyToday >= req.PerFamily {
		keep.status = EmailFailed
		return keep, nil
	}
	return emailPlan{status: EmailSending, day: &today, count: storedCount + 1}, nil
}

// CreateInvitation invites an e-mail to the family, with the token's hash already made. Inside one transaction with the
// owner locked: the owner must be on the paid plan, the e-mail not already a person of the family (or the owner's), no
// other invitation of that e-mail waiting, and a place free (research R9). The invitation expires in InvitationTTL.
func (r *Repository) CreateInvitation(ctx context.Context, familyID, invitedBy uuid.UUID, email string, role Role, childID *uuid.UUID, tokenHash []byte, mail EmailRequest) (*Invitation, error) {
	email = normalizeEmail(email)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning the invitation: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	plan, err := lockOwner(ctx, tx, familyID)
	if err != nil {
		return nil, err
	}
	if plan != planPaid {
		return nil, ErrPlanRequired
	}
	if err := ownerLeftForAnotherFamily(ctx, tx, familyID); err != nil {
		return nil, err
	}

	var already bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1 AND lower(email) = $2)
		    OR EXISTS (SELECT 1 FROM family_members m JOIN accounts a ON a.id = m.account_id
		               WHERE m.family_account_id = $1 AND m.status = 'active' AND lower(a.email) = $2)
	`, familyID, email).Scan(&already); err != nil {
		return nil, fmt.Errorf("checking the e-mail: %w", err)
	}
	if already {
		return nil, ErrAlreadyMember
	}

	// A pending invitation past its date no longer blocks a new one: it is closed as expired first.
	if _, err := tx.Exec(ctx, `
		UPDATE family_invitations SET status = 'expired', responded_at = now()
		WHERE family_account_id = $1 AND email = $2 AND status = 'pending' AND expires_at < now()
	`, familyID, email); err != nil {
		return nil, fmt.Errorf("closing an expired invitation: %w", err)
	}
	var pending bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM family_invitations WHERE family_account_id = $1 AND email = $2 AND status = 'pending')`, familyID, email).Scan(&pending); err != nil {
		return nil, fmt.Errorf("checking for a pending invitation: %w", err)
	}
	if pending {
		return nil, ErrInvitationPending
	}

	taken, err := placesTaken(ctx, tx, familyID, uuid.Nil)
	if err != nil {
		return nil, err
	}
	if taken >= MaxPeople {
		return nil, ErrFamilyFull
	}

	plan2, err := r.planEmail(ctx, tx, familyID, mail, nil, 0)
	if err != nil {
		return nil, err
	}
	inv, err := scanInvitation(tx.QueryRow(ctx, `
		WITH i AS (
			INSERT INTO family_invitations (family_account_id, email, role, child_id, token_hash, invited_by_account_id, expires_at,
			                                email_status, email_status_at, email_sends_day, email_sends_count)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8 = 'none' THEN NULL ELSE now() END, $9, $10)
			RETURNING *
		)
		SELECT `+invitationColumns+` FROM i
	`, familyID, email, string(role), childID, tokenHash, invitedBy, r.now().Add(InvitationTTL), string(plan2.status), plan2.day, plan2.count))
	if err != nil {
		return nil, fmt.Errorf("saving the invitation: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the invitation: %w", err)
	}
	return &inv, nil
}

// ownerLeftForAnotherFamily: the owner may have gone to another family since the request was read. With their row locked this
// decides, and an invitation can't be created or resent in a family they no longer own (specs/096 research R3).
func ownerLeftForAnotherFamily(ctx context.Context, tx pgx.Tx, ownerID uuid.UUID) error {
	var member bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM family_members WHERE account_id = $1 AND status = 'active')`, ownerID).Scan(&member); err != nil {
		return fmt.Errorf("checking the owner's family: %w", err)
	}
	if member {
		return ErrAlreadyInFamily
	}
	return nil
}

// Resend gives a pending invitation a new token (its hash) and a new date, and the old link stops working. A place has to
// be free if it had expired. ErrInvitationNotFound if it isn't a pending invitation of that family.
func (r *Repository) Resend(ctx context.Context, familyID, invitationID uuid.UUID, tokenHash []byte, mail EmailRequest) (*Invitation, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning the resend: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	plan, err := lockOwner(ctx, tx, familyID)
	if err != nil {
		return nil, err
	}
	if plan != planPaid {
		return nil, ErrPlanRequired
	}
	if err := ownerLeftForAnotherFamily(ctx, tx, familyID); err != nil {
		return nil, err
	}
	taken, err := placesTaken(ctx, tx, familyID, invitationID)
	if err != nil {
		return nil, err
	}
	if taken >= MaxPeople {
		return nil, ErrFamilyFull
	}
	var storedDay *time.Time
	var storedCount int
	err = tx.QueryRow(ctx, `
		SELECT email_sends_day, email_sends_count FROM family_invitations
		WHERE id = $1 AND family_account_id = $2 AND status = 'pending' FOR UPDATE
	`, invitationID, familyID).Scan(&storedDay, &storedCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvitationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the invitation: %w", err)
	}
	plan2, err := r.planEmail(ctx, tx, familyID, mail, storedDay, storedCount)
	if err != nil {
		return nil, err
	}
	inv, err := scanInvitation(tx.QueryRow(ctx, `
		WITH i AS (
			UPDATE family_invitations SET token_hash = $3, expires_at = $4,
				email_status = $5, email_status_at = CASE WHEN $5 = 'none' THEN NULL ELSE now() END,
				email_sends_day = $6, email_sends_count = $7
			WHERE id = $1 AND family_account_id = $2 AND status = 'pending'
			RETURNING *
		)
		SELECT `+invitationColumns+` FROM i
	`, invitationID, familyID, tokenHash, r.now().Add(InvitationTTL), string(plan2.status), plan2.day, plan2.count))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvitationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("resending the invitation: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the resend: %w", err)
	}
	return &inv, nil
}

// Cancel closes a pending invitation of the family. ErrInvitationNotFound if it isn't one.
func (r *Repository) Cancel(ctx context.Context, familyID, invitationID uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE family_invitations SET status = 'canceled', responded_at = now()
		WHERE id = $1 AND family_account_id = $2 AND status = 'pending'
	`, invitationID, familyID)
	if err != nil {
		return fmt.Errorf("canceling the invitation: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrInvitationNotFound
	}
	return nil
}

// PreviewByToken is what a person sees before accepting: only a pending invitation that hasn't expired (anything else is
// ErrInvitationNotFound, with no detail). EmailMatches is for the caller to fill.
func (r *Repository) PreviewByToken(ctx context.Context, tokenHash []byte) (*Preview, error) {
	var p Preview
	var role string
	err := r.pool.QueryRow(ctx, `
		SELECT o.first_name, i.role, COALESCE(ch.first_name, ''), i.email, i.expires_at,
		       COALESCE((SELECT array_agg(c.first_name ORDER BY c.created_at, c.id) FROM children c
		                 WHERE c.account_id = i.family_account_id AND (i.child_id IS NULL OR c.id = i.child_id)), '{}')
		FROM family_invitations i
		JOIN accounts o ON o.id = i.family_account_id
		LEFT JOIN children ch ON ch.id = i.child_id
		WHERE i.token_hash = $1 AND i.status = 'pending' AND i.expires_at >= now()
	`, tokenHash).Scan(&p.OwnerName, &role, &p.ChildFirstName, &p.Email, &p.ExpiresAt, &p.ChildrenFirstNames)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvitationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the invitation: %w", err)
	}
	p.Role = Role(role)
	return &p, nil
}

// invitationRow is what Accept and Decline read of an invitation, locked.
type invitationRow struct {
	id, familyID uuid.UUID
	// invitedBy is nil when whoever invited has since deleted their account (specs/070).
	invitedBy     *uuid.UUID
	email, status string
	role          string
	childID       *uuid.UUID
	expired       bool
	memberID      *uuid.UUID
	consentBy     *uuid.UUID
	consentAt     *time.Time
}

func lockInvitation(ctx context.Context, tx pgx.Tx, tokenHash []byte) (*invitationRow, error) {
	var i invitationRow
	err := tx.QueryRow(ctx, `
		SELECT id, family_account_id, invited_by_account_id, email, status, role, child_id, expires_at < now(), member_id,
		       consent_by_account_id, consent_at
		FROM family_invitations WHERE token_hash = $1 FOR UPDATE
	`, tokenHash).Scan(&i.id, &i.familyID, &i.invitedBy, &i.email, &i.status, &i.role, &i.childID, &i.expired, &i.memberID, &i.consentBy, &i.consentAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvitationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the invitation: %w", err)
	}
	return &i, nil
}

// Accept makes the person a member of the family of the invitation behind the token. The e-mail the session has VERIFIED has
// to be the invited one; the owner must still be on the paid plan; the person must not belong to a family already (one at a
// time), nor be the owner. The invitation is used up in the same transaction. The same person accepting again gets their
// membership back (idempotent); anything else about a used, expired or unknown token is ErrInvitationNotFound.
func (r *Repository) Accept(ctx context.Context, tokenHash []byte, accountID uuid.UUID, verifiedEmail string) (*Member, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("beginning the acceptance: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// The accounts before the invitation, the order Resend takes them in. Which family it is, is read without a lock; the
	// invitation is then looked up again by its token, which a resend in between would have changed.
	var familyID uuid.UUID
	err = tx.QueryRow(ctx, `SELECT family_account_id FROM family_invitations WHERE token_hash = $1`, tokenHash).Scan(&familyID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvitationNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("finding the invitation: %w", err)
	}
	plans, err := lockAccounts(ctx, tx, familyID, accountID)
	if err != nil {
		return nil, err
	}
	inv, err := lockInvitation(ctx, tx, tokenHash)
	if err != nil {
		return nil, err
	}
	if normalizeEmail(verifiedEmail) != inv.email {
		return nil, ErrEmailMismatch
	}
	if inv.status == string(StatusAccepted) && inv.memberID != nil {
		return replayAcceptance(ctx, tx, inv, accountID)
	}
	if inv.status != string(StatusPending) || inv.expired {
		return nil, ErrInvitationNotFound
	}
	if err := checkMayJoin(ctx, tx, inv, accountID, plans); err != nil {
		return nil, err
	}

	var memberID uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO family_members (family_account_id, account_id, role, child_id, invited_by_account_id, consent_by_account_id, consent_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id
	`, inv.familyID, accountID, inv.role, inv.childID, inv.invitedBy, inv.consentBy, inv.consentAt).Scan(&memberID); err != nil {
		return nil, mapAcceptInsertError(err)
	}
	if _, err := tx.Exec(ctx, `UPDATE family_invitations SET status = 'accepted', responded_at = now(), member_id = $2 WHERE id = $1`, inv.id, memberID); err != nil {
		return nil, fmt.Errorf("closing the invitation: %w", err)
	}
	member, err := memberByID(ctx, tx, memberID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the acceptance: %w", err)
	}
	return member, nil
}

// mapAcceptInsertError turns the unique index of "one active family per person" into the domain answer. The ordered lock in
// Accept makes the check before the insert enough in practice; this is the guard for any path that reaches the index first
// (specs/096, T017), so two accepts at once are a 409 and never a 500.
func mapAcceptInsertError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "uq_family_members_active_person" {
		return ErrAlreadyInFamily
	}
	return fmt.Errorf("adding the member: %w", err)
}

// replayAcceptance is the same person accepting again: their membership, if it is still theirs and active (idempotent).
func replayAcceptance(ctx context.Context, tx pgx.Tx, inv *invitationRow, accountID uuid.UUID) (*Member, error) {
	member, err := memberByID(ctx, tx, *inv.memberID)
	if err == nil && member.AccountID == accountID {
		return member, nil
	}
	return nil, ErrInvitationNotFound
}

// checkMayJoin decides, with the family's owner and the person already locked (see lockAccounts) and their plans, whether the
// person can join: the owner is still on the paid plan, it isn't the owner's own family, the person isn't in a family already
// (one at a time) and their own family has nobody in it (specs/096). Nothing is written.
func checkMayJoin(ctx context.Context, tx pgx.Tx, inv *invitationRow, accountID uuid.UUID, plans map[uuid.UUID]string) error {
	if plans[inv.familyID] != planPaid {
		return ErrPlanRequired
	}
	if accountID == inv.familyID {
		return ErrAlreadyMember
	}
	var inAFamily bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM family_members WHERE account_id = $1 AND status = 'active')`, accountID).Scan(&inAFamily); err != nil {
		return fmt.Errorf("checking the person's family: %w", err)
	}
	if inAFamily {
		return ErrAlreadyInFamily
	}
	has, err := ownerHasGuests(ctx, tx, accountID)
	if err != nil {
		return err
	}
	if has {
		return ErrOwnerHasGuests
	}
	return nil
}

func memberByID(ctx context.Context, tx pgx.Tx, id uuid.UUID) (*Member, error) {
	var m Member
	var role string
	err := tx.QueryRow(ctx, `
		SELECT m.id, m.account_id, a.first_name, m.role, m.child_id, m.accepted_at
		FROM family_members m JOIN accounts a ON a.id = m.account_id
		WHERE m.id = $1 AND m.status = 'active'
	`, id).Scan(&m.ID, &m.AccountID, &m.Name, &role, &m.ChildID, &m.Since)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMemberNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the member: %w", err)
	}
	m.Role = Role(role)
	return &m, nil
}

// Decline closes a pending invitation as declined; like accepting, only for the invited e-mail.
func (r *Repository) Decline(ctx context.Context, tokenHash []byte, verifiedEmail string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning the refusal: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	inv, err := lockInvitation(ctx, tx, tokenHash)
	if err != nil {
		return err
	}
	if inv.status != string(StatusPending) || inv.expired {
		return ErrInvitationNotFound
	}
	if normalizeEmail(verifiedEmail) != inv.email {
		return ErrEmailMismatch
	}
	if _, err := tx.Exec(ctx, `UPDATE family_invitations SET status = 'declined', responded_at = now() WHERE id = $1`, inv.id); err != nil {
		return fmt.Errorf("declining the invitation: %w", err)
	}
	return tx.Commit(ctx)
}

// Leave ends the account's active membership by its own decision ("Salir de esta familia"). Immediate, no approval. What the
// person registered stays in the family's account: nothing is copied or deleted. ErrMemberNotFound if the account belongs to
// no family as an invited person.
func (r *Repository) Leave(ctx context.Context, accountID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning leaving the family: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE family_members SET status = 'left', ended_at = now(), ended_by_account_id = $1
		WHERE account_id = $1 AND status = 'active'
	`, accountID)
	if err != nil {
		return fmt.Errorf("leaving the family: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrMemberNotFound
	}
	// The children the person hid show again (specs/074): coming back to a family must not hide them a second time.
	if err := showHiddenChildren(ctx, tx, accountID); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing leaving the family: %w", err)
	}
	return nil
}

// showHiddenChildren makes every child hidden by the account visible again (specs/074-unir-hijo-duplicado): who leaves a family,
// or is removed from it, gets their own children back on their screens.
func showHiddenChildren(ctx context.Context, tx pgx.Tx, accountID uuid.UUID) error {
	if _, err := tx.Exec(ctx, `UPDATE children SET hidden_at = NULL WHERE account_id = $1 AND hidden_at IS NOT NULL`, accountID); err != nil {
		return fmt.Errorf("showing the hidden children: %w", err)
	}
	return nil
}

// RemoveMember ends the membership of a Caregiver or a Child-role member of the family, decided by `actorAccountID`. A Tutor
// can't be removed by anybody, not even by the owner or another Tutor (custody: the only way to cut a Tutor is for the owner
// to stop paying, research R10): ErrCannotRemoveTutor. ErrMemberNotFound if it isn't an active member of that family.
func (r *Repository) RemoveMember(ctx context.Context, familyID, memberID, actorAccountID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning the removal: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var role string
	var memberAccount uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT role, account_id FROM family_members WHERE id = $1 AND family_account_id = $2 AND status = 'active' FOR UPDATE
	`, memberID, familyID).Scan(&role, &memberAccount)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return fmt.Errorf("reading the member: %w", err)
	}
	if role == string(RoleTutor) {
		return ErrCannotRemoveTutor
	}
	if _, err := tx.Exec(ctx, `
		UPDATE family_members SET status = 'removed', ended_at = now(), ended_by_account_id = $2 WHERE id = $1
	`, memberID, actorAccountID); err != nil {
		return fmt.Errorf("removing the member: %w", err)
	}
	if err := showHiddenChildren(ctx, tx, memberAccount); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// SetEmailStatus moves the e-mail of an invitation from one state to another, but only while the invitation still has that
// token (a resend gives it another, and an old send must not touch the state of the new one). It says whether it changed.
func (r *Repository) SetEmailStatus(ctx context.Context, invitationID uuid.UUID, tokenHash []byte, from, to EmailStatus) (bool, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE family_invitations SET email_status = $4, email_status_at = now()
		WHERE id = $1 AND token_hash = $2 AND email_status = $3
	`, invitationID, tokenHash, string(from), string(to))
	if err != nil {
		return false, fmt.Errorf("saving the state of the invitation e-mail: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// StillCurrent says whether the e-mail of the invitation is still worth sending: the invitation is pending, not expired, has that
// token and its e-mail is still 'sending'. The last one matters: the sweep closes as failed what waited too long in the queue
// (a provider outage), and a send that goes out after that would leave the screen saying «no enviado» for an e-mail that arrived.
func (r *Repository) StillCurrent(ctx context.Context, invitationID uuid.UUID, tokenHash []byte) (bool, error) {
	var current bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM family_invitations WHERE id = $1 AND token_hash = $2 AND status = 'pending' AND expires_at > now() AND email_status = 'sending')
	`, invitationID, tokenHash).Scan(&current)
	if err != nil {
		return false, fmt.Errorf("checking the invitation: %w", err)
	}
	return current, nil
}

// SweepStaleSending closes as failed every e-mail left 'sending' for longer than olderThan (the process that had it died or the
// send never ended), so the screen never waits forever. It says how many.
func (r *Repository) SweepStaleSending(ctx context.Context, olderThan time.Duration) (int64, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE family_invitations SET email_status = 'failed', email_status_at = now()
		WHERE email_status = 'sending' AND email_status_at < now() - make_interval(secs => $1)
	`, olderThan.Seconds())
	if err != nil {
		return 0, fmt.Errorf("sweeping the stale e-mail sends: %w", err)
	}
	return tag.RowsAffected(), nil
}

// AccountFirstName is the first name of an account: the only thing of the person who invites that goes in the e-mail.
func (r *Repository) AccountFirstName(ctx context.Context, accountID uuid.UUID) (string, error) {
	var name string
	if err := r.pool.QueryRow(ctx, `SELECT first_name FROM accounts WHERE id = $1`, accountID).Scan(&name); err != nil {
		return "", fmt.Errorf("reading the first name: %w", err)
	}
	return name, nil
}
