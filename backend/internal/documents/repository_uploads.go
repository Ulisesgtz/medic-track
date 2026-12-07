package documents

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
)

// CountPending is how many files this person has waiting (no document yet).
func (r *Repository) CountPending(ctx context.Context, actor uuid.UUID) (int, error) {
	var n int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM document_files WHERE document_id IS NULL AND uploaded_by_account_id = $1`, actor).Scan(&n); err != nil {
		return 0, fmt.Errorf("counting the uploads waiting: %w", err)
	}
	return n, nil
}

// AddUpload records a file already saved in the bucket as waiting for its document. The cap of MaxPending per person is checked
// here with an advisory lock on the person, so simultaneous uploads cannot pass it together. If it fails the caller discards the object.
func (r *Repository) AddUpload(ctx context.Context, s Subject, actor uuid.UUID, ref photos.Ref, name string) (Upload, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Upload{}, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 103))`, actor.String()); err != nil {
		return Upload{}, fmt.Errorf("locking the uploader: %w", err)
	}
	accountID, err := uploadOwner(ctx, tx, s)
	if err != nil {
		return Upload{}, err
	}
	if err := checkRoom(ctx, tx, actor); err != nil {
		return Upload{}, err
	}
	u := Upload{Kind: ref.Type, Size: ref.Size, Name: name}
	if err := tx.QueryRow(ctx, `
		INSERT INTO document_files (account_id, child_id, uploaded_by_account_id, file_kind, original_name, photo_object, photo_size)
		VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
		accountID, s.ChildID, actor, ref.Type, name, ref.Object, ref.Size).Scan(&u.ID); err != nil {
		return Upload{}, fmt.Errorf("saving the upload: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Upload{}, fmt.Errorf("committing the upload: %w", err)
	}
	return u, nil
}

// DeleteUpload takes a waiting file back: only who uploaded it, and only while it waits. Its object goes to the queue of deletions
// in the same transaction. Anything else (another person's, already attached, unknown) is ErrNotFound.
func (r *Repository) DeleteUpload(ctx context.Context, s Subject, actor, id uuid.UUID) error {
	where, arg := subjectWhere(s, "f", 3)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var object string
	err = tx.QueryRow(ctx, `DELETE FROM document_files f WHERE f.id = $1 AND f.document_id IS NULL AND f.uploaded_by_account_id = $2 AND `+where+
		` RETURNING f.photo_object`, id, actor, arg).Scan(&object)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("deleting the upload: %w", err)
	}
	if err := photos.Enqueue(ctx, tx, object); err != nil {
		return fmt.Errorf("queuing the object: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the deletion: %w", err)
	}
	return nil
}

const expireBatch = 500

// ExpirePending drops the waiting files older than PendingTTL and queues their objects, in one transaction. It returns how many.
func (r *Repository) ExpirePending(ctx context.Context, now time.Time) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	n, err := queueDeleted(ctx, tx, `
		DELETE FROM document_files WHERE id IN (
			SELECT id FROM document_files WHERE document_id IS NULL AND created_at < $1 ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED)
		RETURNING photo_object`, now.Add(-PendingTTL), expireBatch)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("committing the expiry: %w", err)
	}
	return n, nil
}

// uploadOwner is the account a waiting file of the subject belongs to (the child's owner, or the person themself).
func uploadOwner(ctx context.Context, tx pgx.Tx, s Subject) (uuid.UUID, error) {
	var accountID uuid.UUID
	var err error
	if s.IsChild() {
		err = tx.QueryRow(ctx, `SELECT account_id FROM children WHERE id = $1 FOR SHARE`, *s.ChildID).Scan(&accountID)
	} else {
		err = tx.QueryRow(ctx, `SELECT id FROM accounts WHERE id = $1`, s.AccountID).Scan(&accountID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrSubjectNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("reading the subject: %w", err)
	}
	return accountID, nil
}

// checkRoom is the cap of waiting files of one person, inside the transaction that holds their advisory lock.
func checkRoom(ctx context.Context, tx pgx.Tx, actor uuid.UUID) error {
	var waiting int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM document_files WHERE document_id IS NULL AND uploaded_by_account_id = $1`, actor).Scan(&waiting); err != nil {
		return fmt.Errorf("counting the uploads waiting: %w", err)
	}
	if waiting >= MaxPending {
		return ErrLimitPending
	}
	return nil
}

// queueDeleted runs a DELETE … RETURNING photo_object and queues every returned object for deletion, in the same transaction. It
// returns how many rows were deleted.
func queueDeleted(ctx context.Context, tx pgx.Tx, query string, args ...any) (int, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return 0, fmt.Errorf("deleting the files: %w", err)
	}
	var objects []string
	for rows.Next() {
		var o string
		if err := rows.Scan(&o); err != nil {
			rows.Close()
			return 0, fmt.Errorf("scanning a deleted file: %w", err)
		}
		objects = append(objects, o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("deleting the files: %w", err)
	}
	for _, o := range objects {
		if err := photos.Enqueue(ctx, tx, o); err != nil {
			return 0, fmt.Errorf("queuing an object: %w", err)
		}
	}
	return len(objects), nil
}
