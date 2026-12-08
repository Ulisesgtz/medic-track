package documents

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

// Repository runs the documents' SQL. Inside a transaction only the transaction is used (never the pool): a request that holds a
// connection and asks for a second one can starve the pool when several arrive at once (the lesson of specs/045).
type Repository struct {
	pool   *pgxpool.Pool
	photos *photos.Service
}

// NewRepository creates a Repository backed by the given pool.
func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

// WithPhotos gives the repository the bucket and the key: files live encrypted in the bucket and links are sealed with the same key.
func (r *Repository) WithPhotos(p *photos.Service) *Repository {
	r.photos = p
	return r
}

// StorageEnabled is whether files and links can be kept at all (R2: without the bucket and the key there is nowhere to put them).
func (r *Repository) StorageEnabled() bool { return r.photos.Enabled() }

// querier is what a pool and a transaction have in common.
type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// subjectWhere is the condition of a row (alias `alias`) belonging to the subject, with its id as the argument `pos`. A child's
// documents filter by child_id, so nothing of a person ever shows in a child (and the other way round).
func subjectWhere(s Subject, alias string, pos int) (string, any) {
	if s.IsChild() {
		return fmt.Sprintf("%s.child_id = $%d", alias, pos), *s.ChildID
	}
	return fmt.Sprintf("%s.child_id IS NULL AND %s.account_id = $%d", alias, alias, pos), s.AccountID
}

// lockSubject locks the row of the child (or of the person's account) for the whole transaction, so simultaneous requests cannot
// pass a cap together and nobody moves the birth date meanwhile. It returns the owner account, the plan and, for a child, the birth.
func lockSubject(ctx context.Context, tx pgx.Tx, s Subject) (accountID uuid.UUID, paid bool, birth *time.Time, err error) {
	if s.IsChild() {
		var b time.Time
		err = tx.QueryRow(ctx, `SELECT c.account_id, c.birth_date, a.plan = 'paid' FROM children c JOIN accounts a ON a.id = c.account_id
			WHERE c.id = $1 FOR UPDATE OF c`, *s.ChildID).Scan(&accountID, &b, &paid)
		birth = &b
	} else {
		err = tx.QueryRow(ctx, `SELECT a.id, `+supplement.PersonalPlanSQL+` FROM accounts a WHERE a.id = $1 FOR UPDATE OF a`, s.AccountID).Scan(&accountID, &paid)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, false, nil, ErrSubjectNotFound
	}
	if err != nil {
		return uuid.Nil, false, nil, fmt.Errorf("locking the subject: %w", err)
	}
	return accountID, paid, birth, nil
}

// Paid is whether the subject's plan is the paid one: a child's is the plan of the owner account; a person's is the plan of their
// own things (their own account, or the family they belong to).
func (r *Repository) Paid(ctx context.Context, s Subject) (bool, error) {
	var paid bool
	var err error
	if s.IsChild() {
		err = r.pool.QueryRow(ctx, `SELECT a.plan = 'paid' FROM children c JOIN accounts a ON a.id = c.account_id WHERE c.id = $1`, *s.ChildID).Scan(&paid)
	} else {
		err = r.pool.QueryRow(ctx, `SELECT `+supplement.PersonalPlanSQL+` FROM accounts a WHERE a.id = $1`, s.AccountID).Scan(&paid)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrSubjectNotFound
	}
	if err != nil {
		return false, fmt.Errorf("reading the plan: %w", err)
	}
	return paid, nil
}

// List is the subject's documents in the order of the spec (study date, then the newest saved): counts only, nothing is read from
// the bucket and nothing is decrypted.
func (r *Repository) List(ctx context.Context, s Subject) ([]Summary, error) {
	where, arg := subjectWhere(s, "d", 1)
	rows, err := r.pool.Query(ctx, `
		SELECT d.id, d.title, d.doc_type, to_char(d.study_date, 'YYYY-MM-DD'), d.place, d.version,
		       (SELECT count(*) FROM document_files f WHERE f.document_id = d.id),
		       (SELECT count(*) FROM document_links l WHERE l.document_id = d.id)
		FROM documents d WHERE `+where+` ORDER BY d.study_date DESC, d.created_at DESC, d.id DESC LIMIT $2`, arg, MaxPerSubject)
	if err != nil {
		return nil, fmt.Errorf("listing the documents: %w", err)
	}
	defer rows.Close()
	out := []Summary{}
	for rows.Next() {
		var d Summary
		if err := rows.Scan(&d.ID, &d.Title, &d.Type, &d.StudyDate, &d.Place, &d.Version, &d.FileCount, &d.LinkCount); err != nil {
			return nil, fmt.Errorf("scanning a document: %w", err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

// Get is one document of the subject with its files and its links opened. A document that does not exist or belongs to another
// subject is ErrNotFound; a link that does not open (wrong key, altered) is photos.ErrStorageUnavailable.
func (r *Repository) Get(ctx context.Context, s Subject, id uuid.UUID) (*Document, error) {
	return r.read(ctx, r.pool, s, id)
}

const documentSelect = `
	SELECT d.id, d.title, d.doc_type, to_char(d.study_date, 'YYYY-MM-DD'), d.place, d.note, d.created_at, cb.first_name,
	       d.corrected_at, kb.first_name, d.version
	FROM documents d
	LEFT JOIN accounts cb ON cb.id = d.created_by_account_id
	LEFT JOIN accounts kb ON kb.id = d.corrected_by_account_id`

func (r *Repository) read(ctx context.Context, q querier, s Subject, id uuid.UUID) (*Document, error) {
	where, arg := subjectWhere(s, "d", 2)
	var d Document
	var correctedAt *time.Time
	var correctedBy *string
	err := q.QueryRow(ctx, documentSelect+` WHERE d.id = $1 AND `+where, id, arg).Scan(
		&d.ID, &d.Title, &d.Type, &d.StudyDate, &d.Place, &d.Note, &d.CreatedAt, &d.CreatedBy, &correctedAt, &correctedBy, &d.Version)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reading the document: %w", err)
	}
	if correctedAt != nil {
		d.Corrected = &Correction{At: *correctedAt, By: correctedBy}
	}
	if d.Files, err = readFiles(ctx, q, id); err != nil {
		return nil, err
	}
	if d.Links, err = r.readLinks(ctx, q, id); err != nil {
		return nil, err
	}
	return &d, nil
}

func readFiles(ctx context.Context, q querier, documentID uuid.UUID) ([]File, error) {
	rows, err := q.Query(ctx, `SELECT id, file_kind, original_name, photo_size FROM document_files WHERE document_id = $1 ORDER BY sort_order`, documentID)
	if err != nil {
		return nil, fmt.Errorf("reading the files: %w", err)
	}
	defer rows.Close()
	out := []File{}
	for rows.Next() {
		var f File
		if err := rows.Scan(&f.ID, &f.Kind, &f.Name, &f.Size); err != nil {
			return nil, fmt.Errorf("scanning a file: %w", err)
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// FileRef is the reference of one file of one document of the subject, to open it. Anything else is ErrNotFound.
func (r *Repository) FileRef(ctx context.Context, s Subject, documentID, fileID uuid.UUID) (photos.Ref, error) {
	where, arg := subjectWhere(s, "d", 3)
	var ref photos.Ref
	err := r.pool.QueryRow(ctx, `
		SELECT f.photo_object, f.photo_size, f.file_kind FROM document_files f JOIN documents d ON d.id = f.document_id
		WHERE f.id = $1 AND d.id = $2 AND `+where, fileID, documentID, arg).Scan(&ref.Object, &ref.Size, &ref.Type)
	if errors.Is(err, pgx.ErrNoRows) {
		return photos.Ref{}, ErrNotFound
	}
	if err != nil {
		return photos.Ref{}, fmt.Errorf("reading the file: %w", err)
	}
	return ref, nil
}

// LoadFile downloads and decrypts a file (photos.ErrStorageUnavailable when the bucket does not answer or the key does not open it).
func (r *Repository) LoadFile(ctx context.Context, ref photos.Ref) ([]byte, error) {
	return r.photos.Load(ctx, ref)
}
