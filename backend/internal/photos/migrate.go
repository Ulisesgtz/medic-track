package photos

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// table is one of the three that keep photos: how «no bytes» is written once the photo moved, and which rows still hold bytes.
type table struct {
	name  string
	empty string // the value `photo` takes once the photo lives in the bucket
	has   string // «this row still has its photo in the database»
}

var tables = []table{
	{"consultations", "''::bytea", "octet_length(photo) > 0"},
	{"vaccine_card_photos", "''::bytea", "octet_length(photo) > 0"},
	{"medicine_cabinet_items", "NULL", "photo IS NOT NULL"},
}

// TableReport is what a run did in one table. Only counts: never a name, an id or a byte of a photo.
type TableReport struct {
	Table string
	// Pending: still in the database after the run (without applying: all that would move).
	Pending int
	// Migrated: moved and verified.
	Migrated int
	// Failed: could not be moved this time (the storage did not answer, the check did not match, or the bytes are no image
	// the app recognises); the photo stays in the database, untouched.
	Failed int
	// Changed: the row was edited while its photo was moving; it is left as it is and the next run sees it again.
	Changed int
}

// Mover moves the photos that are still bytes in the database into the bucket. It never deletes a byte of the database before it
// has downloaded, decrypted and compared (SHA-256) what it uploaded, and every row is its own unit: interrupting it at any point
// leaves each photo either in the database or in the bucket, and running it again finishes (FR-008, FR-009).
type Mover struct {
	Pool *pgxpool.Pool
	Svc  *Service
	// Account limits the run to one account (a first, small run before all of them); uuid.Nil = every account.
	Account uuid.UUID
}

// scope is the condition that limits a query to the account of the run (a uuid, never a text of the user).
func scope(account uuid.UUID) string {
	if account == uuid.Nil {
		return ""
	}
	return " AND account_id = '" + account.String() + "'"
}

// Count says how many photos are still in the database, per table.
func (m *Mover) Count(ctx context.Context) ([]TableReport, error) {
	out := make([]TableReport, 0, len(tables))
	for _, t := range tables {
		n, err := m.pending(ctx, t)
		if err != nil {
			return nil, err
		}
		out = append(out, TableReport{Table: t.name, Pending: n})
	}
	return out, nil
}

func (m *Mover) pending(ctx context.Context, t table) (int, error) {
	var n int
	if err := m.Pool.QueryRow(ctx, `SELECT count(*) FROM `+t.name+` WHERE photo_object IS NULL AND `+t.has+scope(m.Account)).Scan(&n); err != nil {
		return 0, fmt.Errorf("counting the photos still in the database")
	}
	return n, nil
}

// Migrate moves up to batch photos at a time until none is left to try (or ctx ends). A row that fails is not tried again in
// the same run.
func (m *Mover) Migrate(ctx context.Context, batch int) ([]TableReport, error) {
	if batch < 1 {
		batch = 50
	}
	out := make([]TableReport, 0, len(tables))
	for _, t := range tables {
		rep, err := m.moveTable(ctx, t, batch)
		out = append(out, rep)
		if err != nil {
			return out, err
		}
	}
	return out, nil
}

type waiting struct {
	id    uuid.UUID
	bytes []byte
}

// nextBatch reads the next photos still in the database after cursor.
func (m *Mover) nextBatch(ctx context.Context, t table, cursor uuid.UUID, batch int) ([]waiting, error) {
	rows, err := m.Pool.Query(ctx, `SELECT id, photo FROM `+t.name+` WHERE photo_object IS NULL AND `+t.has+scope(m.Account)+` AND id > $1 ORDER BY id LIMIT $2`, cursor, batch)
	if err != nil {
		return nil, fmt.Errorf("reading the photos to move")
	}
	defer rows.Close()
	var chunk []waiting
	for rows.Next() {
		var p waiting
		if err := rows.Scan(&p.id, &p.bytes); err != nil {
			return nil, fmt.Errorf("reading the photos to move")
		}
		chunk = append(chunk, p)
	}
	if rows.Err() != nil {
		return nil, fmt.Errorf("reading the photos to move")
	}
	return chunk, nil
}

func (m *Mover) moveTable(ctx context.Context, t table, batch int) (TableReport, error) {
	rep := TableReport{Table: t.name}
	cursor := uuid.Nil
	for ctx.Err() == nil {
		chunk, err := m.nextBatch(ctx, t, cursor, batch)
		if err != nil {
			return rep, err
		}
		if len(chunk) == 0 {
			break
		}
		for _, p := range chunk {
			cursor = p.id
			switch m.moveOne(ctx, t, p) {
			case moved:
				rep.Migrated++
			case changed:
				rep.Changed++
			default:
				rep.Failed++
			}
		}
	}
	n, err := m.pending(context.WithoutCancel(ctx), t)
	rep.Pending = n
	if err != nil {
		return rep, err
	}
	return rep, ctx.Err()
}

type outcome int

const (
	moved outcome = iota
	changed
	failed
)

// moveOne uploads one photo, downloads it back and compares, and only then points the row to it and empties its bytes in one
// statement that also checks the row did not change meanwhile.
func (m *Mover) moveOne(ctx context.Context, t table, p waiting) outcome {
	want := sha256.Sum256(p.bytes)
	ref, err := m.Svc.Save(ctx, p.bytes)
	if err != nil {
		return failed // not an image the app recognises, or the storage did not answer: it stays where it is
	}
	back, err := m.Svc.Load(ctx, ref)
	if err != nil || sha256.Sum256(back) != want || !bytes.Equal(back, p.bytes) {
		m.Svc.Discard(ctx, ref.Object)
		return failed
	}
	tag, err := m.Pool.Exec(ctx, `UPDATE `+t.name+` SET photo = `+t.empty+`, photo_object = $2, photo_size = $3, photo_type = $4
		WHERE id = $1 AND photo_object IS NULL AND sha256(photo) = $5`, p.id, ref.Object, ref.Size, ref.Type, want[:])
	if err != nil {
		m.Svc.Discard(ctx, ref.Object)
		return failed
	}
	if tag.RowsAffected() == 0 {
		m.Svc.Discard(ctx, ref.Object) // the row changed while it moved: the object is of no use
		return changed
	}
	return moved
}

// Done says whether a run left nothing in the database and nothing failed.
func Done(reports []TableReport) bool {
	for _, r := range reports {
		if r.Pending > 0 || r.Failed > 0 || r.Changed > 0 {
			return false
		}
	}
	return true
}
