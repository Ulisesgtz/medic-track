package migrate

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// MigrationError is a migration that could not be applied. The database is left as it was before it.
type MigrationError struct {
	Version int
	Name    string
	Err     error
}

func (e *MigrationError) Error() string {
	return fmt.Sprintf("migration %04d_%s failed: %v", e.Version, e.Name, e.Err)
}

func (e *MigrationError) Unwrap() error { return e.Err }

// applyOne runs the migration and writes its registry row in one transaction. The file goes in a single call of the
// simple protocol (as psql -f does), so several statements and $$ bodies work without splitting the text.
func applyOne(ctx context.Context, conn *pgx.Conn, m Migration) error {
	fail := func(err error) error { return &MigrationError{Version: m.Version, Name: m.Name, Err: err} }

	tx, err := conn.Begin(ctx)
	if err != nil {
		return fail(err)
	}
	if _, err := tx.Conn().PgConn().Exec(ctx, executableSQL(m.SQL)).ReadAll(); err != nil {
		rollback(tx)
		return fail(err)
	}
	if err := insertRow(ctx, tx, m, howExecuted); err != nil {
		rollback(tx)
		return fail(err)
	}
	if err := tx.Commit(ctx); err != nil {
		rollback(tx)
		return fail(err)
	}
	return nil
}

// rollback uses a context of its own: the caller's may be the one that was cancelled.
func rollback(tx pgx.Tx) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = tx.Rollback(ctx)
}
