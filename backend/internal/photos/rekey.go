package photos

import (
	"bytes"
	"context"
	"fmt"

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

// objectNames lists the photos of a table that live in the bucket.
func (r *Rekeyer) objectNames(ctx context.Context, t table) ([]string, error) {
	rows, err := r.Pool.Query(ctx, `SELECT photo_object FROM `+t.name+` WHERE photo_object IS NOT NULL`+scope(r.Account)+` ORDER BY photo_object`)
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
	out := make([]RekeyReport, 0, len(tables))
	for _, t := range tables {
		rep := RekeyReport{Table: t.name}
		names, err := r.objectNames(ctx, t)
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
	return out, nil
}
