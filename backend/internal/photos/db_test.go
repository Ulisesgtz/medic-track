package photos_test

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping test that requires a live database")
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

// jpeg is a bare JPEG signature plus filler: enough for imagecheck.
func jpeg(fill byte) []byte {
	return append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytes.Repeat([]byte{fill}, 64)...)
}

type fixture struct {
	accountID, childID uuid.UUID
}

func newFixture(t *testing.T, pool *pgxpool.Pool) fixture {
	t.Helper()
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	acc := &account.Account{
		FirstName: "Ana", LastName: "Prueba", Email: "photos." + suffix + "@example.com", Plan: account.PlanPaid,
		Children: []account.Child{{FirstName: "Hijo", LastName: "Prueba", BirthDate: time.Now().AddDate(-3, 0, 0)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM consultations WHERE account_id = $1`,
			`DELETE FROM vaccine_card_photos WHERE account_id = $1`,
			`DELETE FROM medicine_cabinet_items WHERE account_id = $1`,
			`DELETE FROM children WHERE account_id = $1`,
			`DELETE FROM accounts WHERE id = $1`,
		} {
			_, _ = pool.Exec(ctx, q, acc.ID)
		}
	})
	return fixture{accountID: acc.ID, childID: acc.Children[0].ID}
}

// consultation inserts a consultation with a photo kept in the database (the old way).
func (f fixture) consultation(t *testing.T, pool *pgxpool.Pool, photo []byte) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo)
		VALUES ($1, $2, 'Dra. Prueba', CURRENT_DATE, $3) RETURNING id`, f.childID, f.accountID, photo).Scan(&id))
	return id
}

func (f fixture) cardPhoto(t *testing.T, pool *pgxpool.Pool, photo []byte) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO vaccine_card_photos (child_id, account_id, photo) VALUES ($1, $2, $3) RETURNING id`,
		f.childID, f.accountID, photo).Scan(&id))
	return id
}

func (f fixture) cabinetItem(t *testing.T, pool *pgxpool.Pool, photo []byte) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO medicine_cabinet_items (account_id, name, quantity, unit, expires_year, expires_month, photo)
		VALUES ($1, 'Paracetamol', 1, 'box', 2027, 3, $2) RETURNING id`, f.accountID, photo).Scan(&id))
	return id
}

func queued(t *testing.T, pool *pgxpool.Pool, key string) (attempts int, ok bool) {
	t.Helper()
	err := pool.QueryRow(context.Background(), `SELECT attempts FROM photo_object_deletions WHERE object_key = $1`, key).Scan(&attempts)
	return attempts, err == nil
}
