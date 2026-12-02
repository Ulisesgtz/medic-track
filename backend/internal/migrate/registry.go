package migrate

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// How a migration came to be in the registry.
const (
	howExecuted = "executed" // the applier ran it
	howBaseline = "baseline" // it was already there when DEV was adopted
)

// execQuerier is what the registry needs; pgx.Tx, *pgx.Conn and *pgxpool.Pool all satisfy it.
type execQuerier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Applied is one row of schema_migrations.
type Applied struct {
	Version   int
	Name      string
	Checksum  string
	How       string
	AppliedAt time.Time
}

const createRegistry = `CREATE TABLE IF NOT EXISTS schema_migrations (
	version    integer     PRIMARY KEY,
	name       text        NOT NULL,
	checksum   text        NOT NULL,
	applied_at timestamptz NOT NULL DEFAULT now(),
	how        text        NOT NULL CHECK (how IN ('executed', 'baseline'))
)`

func ensureRegistry(ctx context.Context, q execQuerier) error {
	if _, err := q.Exec(ctx, createRegistry); err != nil {
		return fmt.Errorf("creating schema_migrations: %w", err)
	}
	return nil
}

// readRegistry returns the rows by version. A database without the table answers empty and the table is not created.
func readRegistry(ctx context.Context, q execQuerier) (map[int]Applied, error) {
	var exists bool
	if err := q.QueryRow(ctx, `SELECT to_regclass('public.schema_migrations') IS NOT NULL`).Scan(&exists); err != nil {
		return nil, fmt.Errorf("looking for schema_migrations: %w", err)
	}
	out := map[int]Applied{}
	if !exists {
		return out, nil
	}
	rows, err := q.Query(ctx, `SELECT version, name, checksum, how, applied_at FROM schema_migrations`)
	if err != nil {
		return nil, fmt.Errorf("reading schema_migrations: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var a Applied
		if err := rows.Scan(&a.Version, &a.Name, &a.Checksum, &a.How, &a.AppliedAt); err != nil {
			return nil, fmt.Errorf("reading schema_migrations: %w", err)
		}
		out[a.Version] = a
	}
	return out, rows.Err()
}

func insertRow(ctx context.Context, q execQuerier, m Migration, how string) error {
	_, err := q.Exec(ctx, `INSERT INTO schema_migrations (version, name, checksum, how) VALUES ($1, $2, $3, $4)`,
		m.Version, m.Name, m.Checksum, how)
	if err != nil {
		return fmt.Errorf("recording migration %s: %w", m.Label(), err)
	}
	return nil
}
