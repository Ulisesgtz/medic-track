package photos

import (
	"bytes"
	"context"
	"fmt"
	"strings"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// RekeyReport is what a re-encryption did in one table: Total photos in the bucket; Current already open with the first
// identity; Rekeyed were (or, without applying, would be) encrypted again; Failed could not be read or written.
type RekeyReport struct {
	Table                           string
	Total, Current, Rekeyed, Failed int
}

// reseal brings one object to the first identity. needs says it was not under it yet; with apply it is encrypted again under the
// same name and checked by reading it back. An object that fails to open with every identity is an error.
func (s *Service) reseal(ctx context.Context, name string, apply bool) (needs bool, err error) {
	sealed, err := s.fetch(ctx, name)
	if err != nil {
		return false, ErrStorageUnavailable
	}
	if _, err := Open(sealed, s.ids[:1]); err == nil {
		return false, nil
	}
	plain, err := Open(sealed, s.ids)
	if err != nil {
		return false, ErrStorageUnavailable
	}
	if !apply {
		return true, nil
	}
	return true, s.rewrite(ctx, name, plain)
}

// rewrite encrypts plain under the first identity, uploads it under the same name and reads it back to be sure.
func (s *Service) rewrite(ctx context.Context, name string, plain []byte) error {
	fresh, err := Seal(plain, s.recipient)
	if err != nil {
		return ErrStorageUnavailable
	}
	if err := s.store.Put(ctx, name, bytes.NewReader(fresh), int64(len(fresh))); err != nil {
		return ErrStorageUnavailable
	}
	back, err := s.fetch(ctx, name)
	if err != nil {
		return ErrStorageUnavailable
	}
	check, err := Open(back, []age.Identity{s.ids[0]})
	if err != nil || !bytes.Equal(check, plain) {
		return ErrStorageUnavailable
	}
	return nil
}

// Rekeyer encrypts again, under the first identity of the list, every photo that is still under an older one: add the new
// identity at the start of PHOTO_AGE_IDENTITIES, run this, and retire the old one (FR-007).
type Rekeyer struct {
	Pool *pgxpool.Pool
	Svc  *Service
	// Account limits the run to one account; uuid.Nil = every account.
	Account uuid.UUID
}

// rekeyTables are the tables whose objects live in the bucket: the three that kept photos in the database and, since spec 103,
// the files of the documents (which never had bytes in the database, so the mover does not know them).
var rekeyTables = append(append([]string{}, tableNames()...), "document_files")

func tableNames() []string {
	out := make([]string, 0, len(tables))
	for _, t := range tables {
		out = append(out, t.name)
	}
	return out
}

// objectNames lists the photos of a table that live in the bucket.
func (r *Rekeyer) objectNames(ctx context.Context, name string) ([]string, error) {
	rows, err := r.Pool.Query(ctx, `SELECT photo_object FROM `+name+` WHERE photo_object IS NOT NULL`+scope(r.Account)+` ORDER BY photo_object`)
	if err != nil {
		return nil, fmt.Errorf("reading the photos to re-encrypt")
	}
	defer rows.Close()
	var names []string
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			return nil, fmt.Errorf("reading the photos to re-encrypt")
		}
		names = append(names, n)
	}
	if rows.Err() != nil {
		return nil, fmt.Errorf("reading the photos to re-encrypt")
	}
	return names, nil
}

// Run goes through the three tables; what is already under the first identity is skipped, so an interrupted run resumes.
func (r *Rekeyer) Run(ctx context.Context, apply bool) ([]RekeyReport, error) {
	out := make([]RekeyReport, 0, len(rekeyTables)+1)
	for _, table := range rekeyTables {
		rep := RekeyReport{Table: table}
		names, err := r.objectNames(ctx, table)
		if err != nil {
			return out, err
		}
		for _, name := range names {
			if ctx.Err() != nil {
				return append(out, rep), ctx.Err()
			}
			rep.Total++
			needs, err := r.Svc.reseal(ctx, name, apply)
			switch {
			case err != nil:
				rep.Failed++
			case needs:
				rep.Rekeyed++
			default:
				rep.Current++
			}
		}
		out = append(out, rep)
	}
	links, err := r.rekeyLinks(ctx, apply)
	return append(out, links), err
}

// rekeyLinks brings the sealed links of the documents (text in the database, not objects) to the first identity.
func (r *Rekeyer) rekeyLinks(ctx context.Context, apply bool) (RekeyReport, error) {
	rep := RekeyReport{Table: "document_links"}
	rows, err := r.Pool.Query(ctx, `SELECT l.id, l.url_sealed FROM document_links l JOIN documents d ON d.id = l.document_id
		WHERE true`+strings.ReplaceAll(scope(r.Account), "account_id", "d.account_id")+` ORDER BY l.id`)
	if err != nil {
		return rep, fmt.Errorf("reading the links to re-encrypt")
	}
	type link struct {
		id     uuid.UUID
		sealed []byte
	}
	var pending []link
	for rows.Next() {
		var l link
		if err := rows.Scan(&l.id, &l.sealed); err != nil {
			rows.Close()
			return rep, fmt.Errorf("reading the links to re-encrypt")
		}
		pending = append(pending, l)
	}
	rows.Close()
	if rows.Err() != nil {
		return rep, fmt.Errorf("reading the links to re-encrypt")
	}
	for _, l := range pending {
		if ctx.Err() != nil {
			return rep, ctx.Err()
		}
		rep.Total++
		needs, err := r.resealLink(ctx, l.id, l.sealed, apply)
		switch {
		case err != nil:
			rep.Failed++
		case needs:
			rep.Rekeyed++
		default:
			rep.Current++
		}
	}
	return rep, nil
}

// resealLink encrypts a link again under the first identity when it is under an older one. The update only lands if the row still
// holds what was read, and the new text is opened with the first identity alone before it is written.
func (r *Rekeyer) resealLink(ctx context.Context, id uuid.UUID, sealed []byte, apply bool) (bool, error) {
	if _, err := Open(sealed, r.Svc.ids[:1]); err == nil {
		return false, nil
	}
	plain, err := Open(sealed, r.Svc.ids)
	if err != nil {
		return false, ErrStorageUnavailable
	}
	if !apply {
		return true, nil
	}
	fresh, err := Seal(plain, r.Svc.recipient)
	if err != nil {
		return false, ErrStorageUnavailable
	}
	if check, err := Open(fresh, r.Svc.ids[:1]); err != nil || !bytes.Equal(check, plain) {
		return false, ErrStorageUnavailable
	}
	if _, err := r.Pool.Exec(ctx, `UPDATE document_links SET url_sealed = $2 WHERE id = $1 AND url_sealed = $3`, id, fresh, sealed); err != nil {
		return false, ErrStorageUnavailable
	}
	return true, nil
}
