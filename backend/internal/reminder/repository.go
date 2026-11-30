package reminder

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/childhidden"
	"github.com/Ulisesgtz/medic-track/backend/internal/deletionstate"
)

// Repository persists reminder devices and claims the doses to remind.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository creates a reminder Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// UpsertDevice turns reminders on for this browser (its endpoint). An endpoint already known —
// for this account or another one — is updated and moved to accountID: a browser reminds one
// account at a time (research.md R10). created is false when the row already existed. Its
// activation time only moves when it was off or belonged to another account.
func (r *Repository) UpsertDevice(ctx context.Context, accountID uuid.UUID, endpoint, p256dh, auth string) (Device, bool, error) {
	d := Device{AccountID: accountID, Endpoint: endpoint, P256dh: p256dh, Auth: auth, Active: true}
	var created bool
	err := r.pool.QueryRow(ctx, `
		INSERT INTO reminder_devices (account_id, endpoint, p256dh, auth)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (endpoint) DO UPDATE SET
			account_id = EXCLUDED.account_id,
			child_link_id = NULL,
			p256dh = EXCLUDED.p256dh,
			auth = EXCLUDED.auth,
			-- Re-registering an active device of the same account (the app does it on every visit) keeps its
			-- activation time; only a device turned back on, or moved to another account, starts over.
			activated_at = CASE
				WHEN reminder_devices.active AND reminder_devices.account_id = EXCLUDED.account_id THEN reminder_devices.activated_at
				ELSE now()
			END,
			active = true,
			deactivated_at = NULL
		RETURNING id, activated_at, (xmax = 0)
	`, accountID, endpoint, p256dh, auth).Scan(&d.ID, &d.ActivatedAt, &created)
	if err != nil {
		return Device{}, false, fmt.Errorf("upserting reminder device: %w", err)
	}
	return d, created, nil
}

// DeactivateDevice turns reminders off for this account's device with that endpoint. An endpoint
// that isn't this account's is left untouched (and not reported, so nothing leaks about it).
func (r *Repository) DeactivateDevice(ctx context.Context, accountID uuid.UUID, endpoint string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE reminder_devices SET active = false, deactivated_at = now()
		WHERE endpoint = $1 AND account_id = $2 AND active
	`, endpoint, accountID)
	if err != nil {
		return fmt.Errorf("deactivating reminder device: %w", err)
	}
	return nil
}

// DeactivateByID turns a device off because its push service said it no longer exists (404/410).
func (r *Repository) DeactivateByID(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE reminder_devices SET active = false, deactivated_at = now()
		WHERE id = $1 AND active
	`, id)
	if err != nil {
		return fmt.Errorf("deactivating reminder device: %w", err)
	}
	return nil
}

// ClaimDueDoses claims, in one statement, every (dose, person) pair whose reminder is due at `now` and returns them
// (research.md R5, and specs/032-compartir-con-familia for the "per person"). A dose is not taken, scheduled in
// (now-window, now], not "sin registrar" and not canceled; each person with at least see-and-mark access to its child
// (the owner account, an active Tutor or Caregiver of its family, the Child-role member of that child) who has an active
// device activated no later than the dose gets their own pair. The pair is inserted into dose_reminders and only the rows
// that were really inserted come back: the primary key (dose, person) is what makes one reminder per dose and per person
// at most, even across restarts or two instances (a concurrent insert of the same pair waits and then does nothing). A
// dose already taken is never a candidate, so nobody is reminded of a dose another person already marked; and a person who
// left or was removed (their membership is no longer active) is not a recipient from the next tick on.
// `doses.reminder_sent_at` is still written, for whoever reads it, but no longer decides anything.
func (r *Repository) ClaimDueDoses(ctx context.Context, now time.Time, window time.Duration) ([]DueDose, error) {
	rows, err := r.pool.Query(ctx, `
		WITH cand AS (
			`+medicationCandidates+`
		),
		pairs AS (
			SELECT cand.id AS dose_id, a.id AS account_id, cand.scheduled_at
			FROM cand
			JOIN accounts a ON a.id = cand.owner_id
			   OR (cand.child_id IS NOT NULL AND EXISTS (
				SELECT 1 FROM family_members fm
				WHERE fm.account_id = a.id AND fm.family_account_id = cand.owner_id AND fm.status = 'active'
				  AND (fm.role <> 'child' OR fm.child_id = cand.child_id)
			   ))
			   -- A person's own dose (specs/058): besides the person, only who asked for its reminders and still sees it.
			   OR (cand.child_id IS NULL
			       AND EXISTS (SELECT 1 FROM own_consultation_reminder_optins o WHERE o.consultation_id = cand.consultation_id AND o.account_id = a.id)
			       AND (`+access.OwnLevelSQL("cand.owner_id")+`) >= 1)
			WHERE EXISTS (
				SELECT 1 FROM reminder_devices rd
				WHERE rd.account_id = a.id AND rd.active AND rd.activated_at <= cand.scheduled_at
			)
			  -- Specs/070: an account scheduled for deletion gets no reminder (others of the same child still do).
			  AND NOT `+deletionstate.PendingAccountSQL("a.id")+`
			  -- Specs/074: nor of a child its owner hid (the child's own phone still gets it).
			  AND `+childhidden.NotHiddenChildSQL("cand.child_id")+`
			  AND NOT EXISTS (SELECT 1 FROM dose_reminders dr WHERE dr.dose_id = cand.id AND dr.account_id = a.id)
			ORDER BY cand.scheduled_at, a.id
			LIMIT 500
		),
		claimed AS (
			INSERT INTO dose_reminders (dose_id, account_id, sent_at)
			SELECT dose_id, account_id, $1 FROM pairs
			ON CONFLICT (dose_id, account_id) DO NOTHING
			RETURNING dose_id, account_id
		),
		stamp AS (
			UPDATE doses SET reminder_sent_at = $1
			WHERE id IN (SELECT dose_id FROM claimed) AND reminder_sent_at IS NULL
			RETURNING id
		)
		SELECT cand.id, cand.scheduled_at, cand.consultation_id, cand.name,
		       CASE WHEN cand.child_id IS NULL AND claimed.account_id <> cand.owner_id THEN cand.person_name ELSE cand.first_name END,
		       claimed.account_id, a.reminder_detail
		FROM claimed
		JOIN cand ON cand.id = claimed.dose_id
		JOIN accounts a ON a.id = claimed.account_id
		ORDER BY cand.scheduled_at, claimed.account_id
	`, now, window.Seconds())
	if err != nil {
		return nil, fmt.Errorf("claiming due doses: %w", err)
	}
	defer rows.Close()

	var due []DueDose
	for rows.Next() {
		d := DueDose{Source: SourceMedication}
		var detail *string
		if err := rows.Scan(&d.DoseID, &d.ScheduledAt, &d.ConsultationID, &d.MedicationName, &d.ChildFirstName, &d.AccountID, &detail); err != nil {
			return nil, fmt.Errorf("scanning due dose: %w", err)
		}
		if detail != nil {
			mode := DetailMode(*detail)
			d.Detail = &mode
		}
		due = append(due, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating due doses: %w", err)
	}
	return due, nil
}

// ActiveDevicesFor returns the account's active devices activated no later than scheduledAt:
// a dose that was already past when a device was turned on is not reminded there.
func (r *Repository) ActiveDevicesFor(ctx context.Context, accountID uuid.UUID, scheduledAt time.Time) ([]Device, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, endpoint, p256dh, auth, activated_at
		FROM reminder_devices
		WHERE account_id = $1 AND active AND activated_at <= $2
		ORDER BY activated_at
	`, accountID, scheduledAt)
	if err != nil {
		return nil, fmt.Errorf("listing reminder devices: %w", err)
	}
	defer rows.Close()

	var devices []Device
	for rows.Next() {
		d := Device{AccountID: accountID, Active: true}
		if err := rows.Scan(&d.ID, &d.Endpoint, &d.P256dh, &d.Auth, &d.ActivatedAt); err != nil {
			return nil, fmt.Errorf("scanning reminder device: %w", err)
		}
		devices = append(devices, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating reminder devices: %w", err)
	}
	return devices, nil
}
