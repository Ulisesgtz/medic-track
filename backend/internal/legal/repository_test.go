package legal

import (
	"context"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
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

func newAccount(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `INSERT INTO accounts (first_name, last_name, email)
		VALUES ('Ana', 'Legal', $1) RETURNING id`, uuid.NewString()+"@legal.test").Scan(&id))
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM legal_acceptances WHERE account_id = $1`, id)
		_, _ = pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, id)
	})
	return id
}

func accept(t *testing.T, pool *pgxpool.Pool, r *Repository, account uuid.UUID, v Versions) {
	t.Helper()
	require.NoError(t, pgx.BeginFunc(context.Background(), pool, func(tx pgx.Tx) error {
		return r.Insert(context.Background(), tx, account, v)
	}))
}

// twoRounds is a catalog with a material change and then a minor one in the terms.
func twoRounds(t *testing.T) *Catalog {
	s := newSample()
	s.add(Terms, "2027-02-01", true, "importante")
	s.add(Terms, "2027-03-01", false, "menor")
	return s.mustLoad(t)
}

var (
	first  = Versions{Terms: "2027-01-01", Privacy: "2027-01-01", Consent: "2027-01-01"}
	second = Versions{Terms: "2027-02-01", Privacy: "2027-01-01", Consent: "2027-01-01"}
	third  = Versions{Terms: "2027-03-01", Privacy: "2027-01-01", Consent: "2027-01-01"}
)

func state(t *testing.T, r *Repository, account uuid.UUID) State {
	t.Helper()
	s, err := r.StateOf(context.Background(), account)
	require.NoError(t, err)
	return s
}

func pending(t *testing.T, r *Repository, account uuid.UUID) bool {
	t.Helper()
	p, err := r.Pending(context.Background(), account)
	require.NoError(t, err)
	return p
}

func TestRepository_NeverAccepted(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)

	require.Equal(t, State{Status: StatusNever, Changes: []Change{}}, state(t, r, account))
	require.True(t, pending(t, r, account))
}

func TestRepository_OutdatedThenAccepted(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)

	accept(t, pool, r, account, first)
	s := state(t, r, account)
	require.Equal(t, StatusOutdated, s.Status)
	require.Equal(t, first, s.Accepted.Versions)
	require.False(t, s.Accepted.AcceptedAt.IsZero())
	require.Equal(t, []Change{
		{Document: Terms, Version: "2027-02-01", Material: true, Summary: "importante"},
		{Document: Terms, Version: "2027-03-01", Material: false, Summary: "menor"},
	}, s.Changes)
	require.True(t, pending(t, r, account))

	accept(t, pool, r, account, third)
	s = state(t, r, account)
	require.Equal(t, StatusAccepted, s.Status)
	require.Equal(t, third, s.Accepted.Versions)
	require.Empty(t, s.Changes)
	require.False(t, pending(t, r, account))
}

// FR-015: accepting again keeps the first date; a new acceptance never touches the previous one.
func TestRepository_Insert_RepeatingKeepsTheFirstDate(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)

	accept(t, pool, r, account, second)
	before := state(t, r, account).Accepted.AcceptedAt
	accept(t, pool, r, account, second)
	require.Equal(t, before, state(t, r, account).Accepted.AcceptedAt)

	accept(t, pool, r, account, third)
	var rows int
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT count(*) FROM legal_acceptances
		WHERE account_id = $1 AND terms_version = $2 AND accepted_at = $3`, account, second.Terms, before).Scan(&rows))
	require.Equal(t, 1, rows)
}

func TestRepository_AMinorChangeIsListedUntilClosed(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	account := newAccount(t, pool)
	accept(t, pool, r, account, second)

	s := state(t, r, account)
	require.Equal(t, StatusAccepted, s.Status)
	require.Equal(t, []Change{{Document: Terms, Version: "2027-03-01", Material: false, Summary: "menor"}}, s.Changes)

	require.NoError(t, r.SetNoticeSeen(context.Background(), account))
	require.NoError(t, r.SetNoticeSeen(context.Background(), account))
	require.Empty(t, state(t, r, account).Changes)

	// A later minor change shows only what came after the closed notice.
	s2 := newSample()
	s2.add(Terms, "2027-02-01", true, "importante")
	s2.add(Terms, "2027-03-01", false, "menor")
	s2.add(Terms, "2027-04-01", false, "otra")
	later := NewRepository(pool, s2.mustLoad(t))
	require.Equal(t, []Change{{Document: Terms, Version: "2027-04-01", Material: false, Summary: "otra"}}, state(t, later, account).Changes)
}

func TestRepository_DatabaseDown(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	pool.Close()
	ctx := context.Background()

	_, err := r.StateOf(ctx, uuid.New())
	require.Error(t, err)
	_, err = r.Pending(ctx, uuid.New())
	require.Error(t, err)
	require.Error(t, r.SetNoticeSeen(ctx, uuid.New()))
}

// An account that does not exist has accepted nothing.
func TestRepository_UnknownAccount(t *testing.T) {
	pool := testPool(t)
	r := NewRepository(pool, twoRounds(t))
	require.Equal(t, StatusNever, state(t, r, uuid.New()).Status)
}

// The closed notice could not be read: an error, never the list as if nothing had been closed. An account that is gone has
// closed nothing.
func TestRepository_Unseen_AFailedReadIsAnError(t *testing.T) {
	down := testPool(t)
	down.Close()
	changes := []Change{{Document: Terms, Version: "2027-03-01"}}

	_, err := NewRepository(down, twoRounds(t)).unseen(context.Background(), uuid.New(), changes)
	require.Error(t, err)

	left, err := NewRepository(testPool(t), twoRounds(t)).unseen(context.Background(), uuid.New(), changes)
	require.NoError(t, err)
	require.Equal(t, changes, left)
}
