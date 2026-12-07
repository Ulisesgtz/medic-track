package documents

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// reorderShift moves every position out of the way before the final ones are written: UNIQUE (document_id, sort_order) is not
// deferrable and migration 0046 is published, so a reorder goes through positions no list can reach (the caps are 10 and 5).
const reorderShift = 1000

// Update corrects a document in ONE transaction with the subject and the document locked. A version that is not the saved one is a
// ConflictError. The lists are the final ones, in order: what is missing is deleted (its object queued in the same transaction), the
// waiting files are attached and the links are sealed. Saving the same thing writes nothing: no stamp and no new version. Adding a
// file or a link asks the plan of the subject; removing and changing texts never do.
func (r *Repository) Update(ctx context.Context, s Subject, actor, id uuid.UUID, c Cleaned, items []FileItem, version int) (*Document, error) {
	sealed, err := r.sealLinks(c.Links)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	_, paid, birth, err := lockSubject(ctx, tx, s)
	if err != nil {
		return nil, err
	}
	plan, err := r.preparedEdit(ctx, tx, s, id, version, birth, paid, c, items)
	if err != nil {
		return nil, err
	}
	if plan.changed {
		if err := r.applyEdit(ctx, tx, s, actor, id, c, items, sealed, plan); err != nil {
			return nil, err
		}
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

// preparedEdit locks the document, checks the version, the date, the plan and the caps, and works out what changes.
func (r *Repository) preparedEdit(ctx context.Context, tx pgx.Tx, s Subject, id uuid.UUID, version int, birth *time.Time, paid bool, c Cleaned, items []FileItem) (editPlan, error) {
	cur, err := lockDocument(ctx, tx, s, id)
	if err != nil {
		return editPlan{}, err
	}
	if cur.version != version {
		return editPlan{}, &ConflictError{CurrentVersion: cur.version}
	}
	if err := checkBirth(c.StudyDate, birth); err != nil {
		return editPlan{}, err
	}
	files, links, err := r.savedLists(ctx, tx, id)
	if err != nil {
		return editPlan{}, err
	}
	plan, err := planEdit(cur, c, items, files, links)
	if err != nil {
		return editPlan{}, err
	}
	if err := checkCaps(len(items), len(c.Links)); err != nil {
		return editPlan{}, err
	}
	if plan.adds() > 0 && !paid {
		return editPlan{}, ErrPlanRequired
	}
	return plan, nil
}

// lockDocument locks the document of the subject and reads its texts and version. Another subject's or an unknown one is ErrNotFound.
func lockDocument(ctx context.Context, tx pgx.Tx, s Subject, id uuid.UUID) (savedFields, error) {
	where, arg := subjectWhere(s, "d", 2)
	var cur savedFields
	err := tx.QueryRow(ctx, `
		SELECT d.title, d.doc_type, to_char(d.study_date, 'YYYY-MM-DD'), d.place, d.note, d.version
		FROM documents d WHERE d.id = $1 AND `+where+` FOR UPDATE OF d`, id, arg).Scan(
		&cur.title, &cur.docType, &cur.studyDate, &cur.place, &cur.note, &cur.version)
	if errors.Is(err, pgx.ErrNoRows) {
		return savedFields{}, ErrNotFound
	}
	if err != nil {
		return savedFields{}, fmt.Errorf("locking the document: %w", err)
	}
	return cur, nil
}

// savedLists reads the files and the links the document has before the edit.
func (r *Repository) savedLists(ctx context.Context, tx pgx.Tx, id uuid.UUID) ([]fileRow, []linkRow, error) {
	files, err := savedFiles(ctx, tx, id)
	if err != nil {
		return nil, nil, err
	}
	links, err := r.savedLinks(ctx, tx, id)
	return files, links, err
}

func savedFiles(ctx context.Context, tx pgx.Tx, documentID uuid.UUID) ([]fileRow, error) {
	rows, err := tx.Query(ctx, `SELECT id, photo_object FROM document_files WHERE document_id = $1 ORDER BY sort_order`, documentID)
	if err != nil {
		return nil, fmt.Errorf("reading the files: %w", err)
	}
	defer rows.Close()
	var out []fileRow
	for rows.Next() {
		var f fileRow
		if err := rows.Scan(&f.id, &f.object); err != nil {
			return nil, fmt.Errorf("scanning a file: %w", err)
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// savedLinks reads the links of the document with their address opened, to compare them with what the edit sends.
func (r *Repository) savedLinks(ctx context.Context, tx pgx.Tx, documentID uuid.UUID) ([]linkRow, error) {
	rows, err := tx.Query(ctx, `SELECT id, url_sealed, name FROM document_links WHERE document_id = $1 ORDER BY sort_order`, documentID)
	if err != nil {
		return nil, fmt.Errorf("reading the links: %w", err)
	}
	defer rows.Close()
	var out []linkRow
	for rows.Next() {
		var l linkRow
		var sealed []byte
		if err := rows.Scan(&l.id, &sealed, &l.name); err != nil {
			return nil, fmt.Errorf("scanning a link: %w", err)
		}
		link, err := r.openLink(sealed)
		if err != nil {
			return nil, err
		}
		l.url = link.URL
		out = append(out, l)
	}
	return out, rows.Err()
}

// applyEdit writes the change: removes, shifts, then puts every file and link in its final place, and stamps the document.
func (r *Repository) applyEdit(ctx context.Context, tx pgx.Tx, s Subject, actor, id uuid.UUID, c Cleaned, items []FileItem, sealed [][]byte, plan editPlan) error {
	if err := applyFiles(ctx, tx, s, actor, id, items, plan); err != nil {
		return err
	}
	if err := applyLinks(ctx, tx, id, c.Links, sealed, plan); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE documents SET title = $2, doc_type = $3, study_date = $4, place = $5, note = $6,
		       corrected_by_account_id = $7, corrected_at = now(), version = version + 1
		WHERE id = $1`, id, c.Title, c.Type, c.StudyDate, c.Place, c.Note, actor); err != nil {
		return fmt.Errorf("correcting the document: %w", err)
	}
	return nil
}

func applyFiles(ctx context.Context, tx pgx.Tx, s Subject, actor, id uuid.UUID, items []FileItem, plan editPlan) error {
	for _, f := range plan.removedFiles {
		if _, err := queueDeleted(ctx, tx, `DELETE FROM document_files WHERE id = $1 AND document_id = $2 RETURNING photo_object`, f.id, id); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE document_files SET sort_order = sort_order + $2 WHERE document_id = $1`, id, reorderShift); err != nil {
		return fmt.Errorf("moving the files: %w", err)
	}
	for i, it := range items {
		if it.Keep != uuid.Nil {
			if _, err := tx.Exec(ctx, `UPDATE document_files SET sort_order = $3 WHERE id = $1 AND document_id = $2`, it.Keep, id, i); err != nil {
				return fmt.Errorf("ordering a file: %w", err)
			}
			continue
		}
		if err := attachUploads(ctx, tx, s, id, actor, []uuid.UUID{it.Upload}, i); err != nil {
			return err
		}
	}
	return nil
}

func applyLinks(ctx context.Context, tx pgx.Tx, id uuid.UUID, links []Link, sealed [][]byte, plan editPlan) error {
	for _, gone := range plan.removedLinks {
		if _, err := tx.Exec(ctx, `DELETE FROM document_links WHERE id = $1 AND document_id = $2`, gone, id); err != nil {
			return fmt.Errorf("removing a link: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE document_links SET sort_order = sort_order + $2 WHERE document_id = $1`, id, reorderShift); err != nil {
		return fmt.Errorf("moving the links: %w", err)
	}
	for i, l := range links {
		if l.ID == nil {
			if err := insertLinks(ctx, tx, id, []Link{l}, [][]byte{sealed[i]}, i); err != nil {
				return err
			}
			continue
		}
		if _, err := tx.Exec(ctx, `UPDATE document_links SET url_sealed = $3, name = $4, sort_order = $5 WHERE id = $1 AND document_id = $2`,
			*l.ID, id, sealed[i], l.Name, i); err != nil {
			return fmt.Errorf("correcting a link: %w", err)
		}
	}
	return nil
}

// Delete removes a document for good with its files and links, and queues every object of its files, in one transaction. It needs
// no plan. A document of another subject or unknown is ErrNotFound.
func (r *Repository) Delete(ctx context.Context, s Subject, id uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("starting transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := lockDocument(ctx, tx, s, id); err != nil {
		return err
	}
	if _, err := queueDeleted(ctx, tx, `DELETE FROM document_files WHERE document_id = $1 RETURNING photo_object`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM document_links WHERE document_id = $1`, id); err != nil {
		return fmt.Errorf("deleting the links: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM documents WHERE id = $1`, id); err != nil {
		return fmt.Errorf("deleting the document: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing the deletion: %w", err)
	}
	return nil
}
