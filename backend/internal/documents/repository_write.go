package documents

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	beforeBirthError       = ValidationErrors{{Field: "studyDate", Message: CodeBeforeBirth}}
	attachmentsRequiredErr = ValidationErrors{{Field: "attachments", Message: CodeRequired}}
	uploadInvalidErr       = ValidationErrors{{Field: "upload", Message: CodeInvalid}}
)

// checkBirth is the study date against the birth date of the child (a person has none).
func checkBirth(date time.Time, birth *time.Time) error {
	if birth == nil {
		return nil
	}
	b := time.Date(birth.Year(), birth.Month(), birth.Day(), 0, 0, 0, 0, time.UTC)
	if date.Before(b) {
		return beforeBirthError
	}
	return nil
}

// checkCaps is the caps of one document: files, links and at least one of them.
func checkCaps(files, links int) error {
	switch {
	case files > MaxFiles:
		return ErrLimitFiles
	case links > MaxLinks:
		return ErrLimitLinks
	case files+links == 0:
		return attachmentsRequiredErr
	}
	return nil
}

// Create saves a document in ONE transaction with the subject's row locked: the plan, the cap of documents, the date against the
// birth and the attachments (the waiting files must be the writer's, of this subject and not expired) are all checked there, so
// nothing is written unless everything is. The links are sealed first (no database needed for it).
func (r *Repository) Create(ctx context.Context, s Subject, actor uuid.UUID, c Cleaned, uploads []uuid.UUID) (*Document, error) {
	sealed, err := r.sealLinks(c.Links)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	accountID, paid, birth, err := lockSubject(ctx, tx, s)
	if err != nil {
		return nil, err
	}
	if !paid {
		return nil, ErrPlanRequired
	}
	if err := guardCreate(ctx, tx, s, c, birth, len(uploads), len(c.Links)); err != nil {
		return nil, err
	}
	id, err := insertDocument(ctx, tx, s, accountID, actor, c, uploads, sealed)
	if err != nil {
		return nil, err
	}
	d, err := r.read(ctx, tx, s, id)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("committing the document: %w", err)
	}
	return d, nil
}

func guardCreate(ctx context.Context, tx pgx.Tx, s Subject, c Cleaned, birth *time.Time, files, links int) error {
	where, arg := subjectWhere(s, "d", 1)
	var kept int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM documents d WHERE `+where, arg).Scan(&kept); err != nil {
		return fmt.Errorf("counting the documents: %w", err)
	}
	if kept >= MaxPerSubject {
		return ErrLimitDocuments
	}
	if err := checkBirth(c.StudyDate, birth); err != nil {
		return err
	}
	return checkCaps(files, links)
}

// attachUploads moves the writer's waiting files into the document, in order (from position `first`). A file that is not waiting, is
// not the writer's, belongs to another subject, was already attached or expired is ErrUploadInvalid and the whole save is undone.
func attachUploads(ctx context.Context, tx pgx.Tx, s Subject, documentID, actor uuid.UUID, uploads []uuid.UUID, first int) error {
	where, arg := subjectWhere(s, "f", 4)
	for i, up := range uploads {
		tag, err := tx.Exec(ctx, `
			UPDATE document_files f SET document_id = $1, sort_order = $5
			WHERE f.id = $2 AND f.document_id IS NULL AND f.uploaded_by_account_id = $3 AND `+where+` AND f.created_at > now() - make_interval(secs => $6)`,
			documentID, up, actor, arg, first+i, PendingTTL.Seconds())
		if err != nil {
			return fmt.Errorf("attaching a file: %w", err)
		}
		if tag.RowsAffected() != 1 {
			return uploadInvalidErr
		}
	}
	return nil
}

func insertLinks(ctx context.Context, tx pgx.Tx, documentID uuid.UUID, links []Link, sealed [][]byte, first int) error {
	for i, l := range links {
		if _, err := tx.Exec(ctx, `INSERT INTO document_links (document_id, url_sealed, name, sort_order) VALUES ($1, $2, $3, $4)`,
			documentID, sealed[i], l.Name, first+i); err != nil {
			return fmt.Errorf("saving a link: %w", err)
		}
	}
	return nil
}

// insertDocument writes the document row and, in order, its waiting files and its sealed links.
func insertDocument(ctx context.Context, tx pgx.Tx, s Subject, accountID, actor uuid.UUID, c Cleaned, uploads []uuid.UUID, sealed [][]byte) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO documents (account_id, child_id, title, doc_type, study_date, place, note, created_by_account_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
		accountID, s.ChildID, c.Title, c.Type, c.StudyDate, c.Place, c.Note, actor).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("saving the document: %w", err)
	}
	if err := attachUploads(ctx, tx, s, id, actor, uploads, 0); err != nil {
		return uuid.Nil, err
	}
	if err := insertLinks(ctx, tx, id, c.Links, sealed, 0); err != nil {
		return uuid.Nil, err
	}
	return id, nil
}
