package doctorlink_test

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctorlink"
	"github.com/Ulisesgtz/medic-track/backend/internal/securetoken"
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

func newRepo(pool *pgxpool.Pool) *doctorlink.Repository {
	return doctorlink.NewRepository(pool, consultation.NewRepository(pool))
}

type family struct {
	accountID, childID uuid.UUID
}

func newFamily(t *testing.T, pool *pgxpool.Pool, plan account.Plan) family {
	t.Helper()
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	clerk := "user_doclink_" + suffix
	acc := &account.Account{
		FirstName: "Ana", LastName: "Prueba", Email: "doclink." + suffix + "@example.com", Plan: plan, ClerkUserID: &clerk,
		Children: []account.Child{{FirstName: "Mateo", LastName: "Prueba", BirthDate: time.Now().UTC().AddDate(-8, 0, 0)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	return family{accountID: acc.ID, childID: acc.Children[0].ID}
}

func paidFamily(t *testing.T, pool *pgxpool.Pool) family { return newFamily(t, pool, account.PlanPaid) }

func create(t *testing.T, r *doctorlink.Repository, f family) (*doctorlink.Link, string) {
	t.Helper()
	link, token, err := r.Create(context.Background(), f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionConsultations}, doctorlink.Validity7d, nil)
	require.NoError(t, err)
	return link, token
}

// seed inserts a link directly, created and expiring at the given offsets from now, optionally cut at revokedAgo.
func seed(t *testing.T, pool *pgxpool.Pool, f family, createdAgo, expiresIn time.Duration, revokedAgo *time.Duration) uuid.UUID {
	t.Helper()
	_, hash, err := securetoken.NewToken()
	require.NoError(t, err)
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO doctor_links (child_id, account_id, token_hash, sections, expires_at, created_at, created_by, revoked_at)
		VALUES ($1, $2, $3, ARRAY['record'], now() + make_interval(secs => $4), now() - make_interval(secs => $5), $2,
		        CASE WHEN $6::float8 IS NULL THEN NULL ELSE now() - make_interval(secs => $6::float8) END) RETURNING id`,
		f.childID, f.accountID, hash, expiresIn.Seconds(), createdAgo.Seconds(), secondsOrNil(revokedAgo)).Scan(&id))
	return id
}

func secondsOrNil(d *time.Duration) any {
	if d == nil {
		return nil
	}
	return d.Seconds()
}

func ago(d time.Duration) *time.Duration { return &d }

func TestCreate_MakesALinkAndOnlyStoresTheHash(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	note := "  Dra. Pérez "
	link, token, err := newRepo(pool).Create(context.Background(), f.childID, f.accountID,
		[]doctorlink.Section{doctorlink.SectionGrowth, doctorlink.SectionRecord}, doctorlink.Validity24h, &note)
	require.NoError(t, err)

	hash, ok := securetoken.ParseToken(token)
	require.True(t, ok, "the token has the shape of a secret")
	require.Equal(t, f.childID, link.ChildID)
	require.Equal(t, []doctorlink.Section{doctorlink.SectionGrowth, doctorlink.SectionRecord}, link.Sections)
	require.Equal(t, doctorlink.StateActive, doctorlink.State(*link, time.Now()))
	require.WithinDuration(t, link.CreatedAt.Add(24*time.Hour), link.ExpiresAt, time.Second)
	require.Nil(t, link.LastOpenedAt)
	require.NotNil(t, link.CreatedBy)
	require.Equal(t, "Ana", *link.CreatedBy)

	var stored []byte
	var asText string
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT token_hash, row_to_json(l)::text FROM doctor_links l WHERE id = $1`, link.ID).Scan(&stored, &asText))
	require.Equal(t, hash, stored)
	require.NotContains(t, asText, token, "D2: the identifier is in no column")
}

func TestCreate_NeedsThePaidPlan(t *testing.T) {
	pool := testPool(t)
	f := newFamily(t, pool, account.PlanFree)
	_, _, err := newRepo(pool).Create(context.Background(), f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity7d, nil)
	var limit *consultation.PlanLimitError
	require.ErrorAs(t, err, &limit)
	require.Equal(t, consultation.PlanLimitDoctorLink, limit.Reason)
}

func TestCreate_UnknownChild(t *testing.T) {
	pool := testPool(t)
	_, _, err := newRepo(pool).Create(context.Background(), uuid.New(), uuid.New(), []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity7d, nil)
	require.ErrorIs(t, err, doctorlink.ErrNotFound)
}

func TestCreate_AtMostFiveInForce(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	r := newRepo(pool)
	var first *doctorlink.Link
	for i := 0; i < doctorlink.MaxActivePerChild; i++ {
		l, _ := create(t, r, f)
		if first == nil {
			first = l
		}
	}
	_, _, err := r.Create(context.Background(), f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity7d, nil)
	require.ErrorIs(t, err, doctorlink.ErrLimit)

	_, err = r.Revoke(context.Background(), f.childID, first.ID, f.accountID)
	require.NoError(t, err)
	create(t, r, f) // a cut link frees its place
}

func TestCreate_EndedLinksDoNotCount(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	for i := 0; i < 3; i++ {
		seed(t, pool, f, 3*24*time.Hour, -time.Hour, nil)           // expired
		seed(t, pool, f, 3*24*time.Hour, time.Hour, ago(time.Hour)) // cut
	}
	r := newRepo(pool)
	for i := 0; i < doctorlink.MaxActivePerChild; i++ {
		create(t, r, f)
	}
}

// smallPool is a pool of `max` connections: with more requests than connections, a Create that took a second connection while it
// holds the first (the plan read, before it went through the transaction) waits forever for one that never frees up.
func smallPool(t *testing.T, max int32) *pgxpool.Pool {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	cfg.MaxConns = max
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func TestCreate_SimultaneousRequestsCannotPassTheLimit(t *testing.T) {
	f := paidFamily(t, testPool(t))
	pool := smallPool(t, 2)
	r := newRepo(pool)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	results := make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _, err := r.Create(ctx, f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity24h, nil)
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	made := 0
	for err := range results {
		if err == nil {
			made++
		} else {
			require.ErrorIs(t, err, doctorlink.ErrLimit)
		}
	}
	require.Equal(t, doctorlink.MaxActivePerChild, made)
}

func TestList_SplitsInForceFromRecentlyEnded(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	r := newRepo(pool)
	older := seed(t, pool, f, 2*time.Hour, time.Hour, nil)
	newer := seed(t, pool, f, time.Hour, time.Hour, nil)
	cutRecently := seed(t, pool, f, 10*24*time.Hour, 24*time.Hour, ago(time.Hour))
	expiredLongAgo := seed(t, pool, f, 40*24*time.Hour, -20*24*time.Hour, nil) // ended 20 days ago
	expiredAncient := seed(t, pool, f, 200*24*time.Hour, -100*24*time.Hour, nil)
	cutAncient := seed(t, pool, f, 200*24*time.Hour, 24*time.Hour, ago(95*24*time.Hour))
	other := paidFamily(t, pool)
	seed(t, pool, other, time.Hour, time.Hour, nil)

	got, err := r.List(context.Background(), f.childID)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{newer, older}, ids(got.Active), "newest first")
	require.Equal(t, []uuid.UUID{cutRecently, expiredLongAgo}, ids(got.Previous), "latest end first, older than 90 days left out")
	require.NotContains(t, ids(got.Previous), expiredAncient)
	require.NotContains(t, ids(got.Previous), cutAncient)
	require.Equal(t, "Ana", *got.Active[0].CreatedBy)
	require.Equal(t, doctorlink.StateRevoked, doctorlink.State(got.Previous[0], time.Now()))
	require.Equal(t, doctorlink.StateExpired, doctorlink.State(got.Previous[1], time.Now()))
}

func TestList_CreatedByIsNilWhenTheAccountIsGone(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	id := seed(t, pool, f, time.Hour, time.Hour, nil)
	_, err := pool.Exec(context.Background(), `UPDATE doctor_links SET created_by = NULL WHERE id = $1`, id)
	require.NoError(t, err)
	got, err := newRepo(pool).List(context.Background(), f.childID)
	require.NoError(t, err)
	require.Len(t, got.Active, 1)
	require.Nil(t, got.Active[0].CreatedBy)
}

func ids(links []doctorlink.Link) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(links))
	for _, l := range links {
		out = append(out, l.ID)
	}
	return out
}

func TestRevoke(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	r := newRepo(pool)
	ctx := context.Background()

	link, _ := create(t, r, f)
	cut, err := r.Revoke(ctx, f.childID, link.ID, f.accountID)
	require.NoError(t, err)
	require.NotNil(t, cut.RevokedAt)
	var by uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `SELECT revoked_by FROM doctor_links WHERE id = $1`, link.ID).Scan(&by))
	require.Equal(t, f.accountID, by)

	again, err := r.Revoke(ctx, f.childID, link.ID, f.accountID)
	require.NoError(t, err, "cutting twice is the same as once")
	require.True(t, cut.RevokedAt.Equal(*again.RevokedAt), "the first cut time is kept")

	expired := seed(t, pool, f, 3*24*time.Hour, -time.Hour, nil)
	_, err = r.Revoke(ctx, f.childID, expired, f.accountID)
	require.ErrorIs(t, err, doctorlink.ErrEnded)

	stranger := paidFamily(t, pool)
	_, err = r.Revoke(ctx, stranger.childID, link.ID, stranger.accountID)
	require.ErrorIs(t, err, doctorlink.ErrNotFound, "a link of another child is not found")
	_, err = r.Revoke(ctx, f.childID, uuid.New(), f.accountID)
	require.ErrorIs(t, err, doctorlink.ErrNotFound)
}

// hideChild makes the family's child hidden: its owner is an active Tutor of another family and marked it hidden (specs/074).
func hideChild(t *testing.T, pool *pgxpool.Pool, f family) {
	t.Helper()
	ctx := context.Background()
	host := paidFamily(t, pool)
	_, err := pool.Exec(ctx, `INSERT INTO family_members (family_account_id, account_id, role, invited_by_account_id) VALUES ($1, $2, 'tutor', $1)`, host.accountID, f.accountID)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `UPDATE children SET hidden_at = now() WHERE id = $1`, f.childID)
	require.NoError(t, err)
}

func TestOpen(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name  string
		setup func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (token string, f family)
		opens bool
	}{
		{"happy path", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			_, token := create(t, r, f)
			return token, f
		}, true},
		{"well-formed but unknown", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			token, _, err := securetoken.NewToken()
			require.NoError(t, err)
			return token, paidFamily(t, pool)
		}, false},
		{"cut", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			link, token := create(t, r, f)
			_, err := r.Revoke(ctx, f.childID, link.ID, f.accountID)
			require.NoError(t, err)
			return token, f
		}, false},
		{"expired", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			_, token := create(t, r, f)
			_, err := pool.Exec(ctx, `UPDATE doctor_links SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE child_id = $1`, f.childID)
			require.NoError(t, err)
			return token, f
		}, false},
		{"hidden child", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			_, token := create(t, r, f)
			hideChild(t, pool, f)
			return token, f
		}, false},
		{"account being deleted", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			_, token := create(t, r, f)
			_, err := pool.Exec(ctx, `INSERT INTO account_deletions (account_id, scheduled_for) VALUES ($1, now() + interval '30 days')`, f.accountID)
			require.NoError(t, err)
			return token, f
		}, false},
		{"family on the free plan", func(t *testing.T, pool *pgxpool.Pool, r *doctorlink.Repository) (string, family) {
			f := paidFamily(t, pool)
			_, token := create(t, r, f)
			_, err := pool.Exec(ctx, `UPDATE accounts SET plan = 'free' WHERE id = $1`, f.accountID)
			require.NoError(t, err)
			return token, f
		}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			pool := testPool(t)
			r := newRepo(pool)
			token, f := tc.setup(t, pool, r)
			hash, ok := securetoken.ParseToken(token)
			require.True(t, ok)

			got, err := r.Open(ctx, hash)
			var opened *time.Time
			require.NoError(t, pool.QueryRow(ctx, `SELECT max(last_opened_at) FROM doctor_links WHERE child_id = $1`, f.childID).Scan(&opened))
			if !tc.opens {
				require.ErrorIs(t, err, doctorlink.ErrUnavailable)
				require.Nil(t, got)
				require.Nil(t, opened, "a failed open leaves no trace")
				return
			}
			require.NoError(t, err)
			require.Equal(t, f.childID, got.ChildID)
			require.Equal(t, []doctorlink.Section{doctorlink.SectionConsultations}, got.Sections)
			require.True(t, got.ExpiresAt.After(time.Now().Add(6*24*time.Hour)))
			require.NotNil(t, opened)
			require.WithinDuration(t, time.Now(), *opened, 5*time.Second)
		})
	}
}

func TestOpen_ComesBackWhenThePlanReturns(t *testing.T) {
	pool := testPool(t)
	r := newRepo(pool)
	f := paidFamily(t, pool)
	_, token := create(t, r, f)
	hash, _ := securetoken.ParseToken(token)
	ctx := context.Background()

	_, err := pool.Exec(ctx, `UPDATE accounts SET plan = 'free' WHERE id = $1`, f.accountID)
	require.NoError(t, err)
	_, err = r.Open(ctx, hash)
	require.ErrorIs(t, err, doctorlink.ErrUnavailable)
	_, err = pool.Exec(ctx, `UPDATE accounts SET plan = 'paid' WHERE id = $1`, f.accountID)
	require.NoError(t, err)
	_, err = r.Open(ctx, hash)
	require.NoError(t, err, "FR-025: nothing was stored about the plan")
}

// A database that fails is an error, never an answer about the link: no method turns it into ErrUnavailable or ErrNotFound.
func TestDatabaseFailuresAreErrors(t *testing.T) {
	pool := testPool(t)
	r := newRepo(pool)
	f := paidFamily(t, pool)
	link, token := create(t, r, f)
	hash, _ := securetoken.ParseToken(token)
	pool.Close()

	ctx := context.Background()
	_, _, err := r.Create(ctx, f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity24h, nil)
	require.Error(t, err)
	_, err = r.List(ctx, f.childID)
	require.Error(t, err)
	_, err = r.Revoke(ctx, f.childID, link.ID, f.accountID)
	require.Error(t, err)
	require.NotErrorIs(t, err, doctorlink.ErrNotFound)
	_, err = r.Open(ctx, hash)
	require.Error(t, err)
	require.NotErrorIs(t, err, doctorlink.ErrUnavailable)
}

// Deterministic form of the same rule: with ONE connection, the plan read has to go through the transaction that holds it.
func TestCreate_ReadsThePlanInsideTheTransactionThatHoldsTheLock(t *testing.T) {
	f := paidFamily(t, testPool(t))
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	link, _, err := newRepo(smallPool(t, 1)).Create(ctx, f.childID, f.accountID, []doctorlink.Section{doctorlink.SectionRecord}, doctorlink.Validity7d, nil)
	require.NoError(t, err)
	require.NotNil(t, link)
}

// SC-006: 10 000 random identifiers open no link. The real link is in the database the whole time. All 10 000 hashes are compared
// with what is stored in ONE statement (a call to Open for each would be 10 000 round trips for the same comparison), and a
// sample goes through Open itself so the whole path, not only the comparison, answers «unavailable».
func TestOpen_TenThousandRandomIdentifiersOpenNothing(t *testing.T) {
	pool := testPool(t)
	f := paidFamily(t, pool)
	r := newRepo(pool)
	link, token := create(t, r, f)
	hashes := make([][]byte, 0, 10_000)
	for len(hashes) < 10_000 {
		_, hash, err := securetoken.NewToken()
		require.NoError(t, err)
		hashes = append(hashes, hash)
	}
	var hits int
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT count(*) FROM doctor_links WHERE token_hash = ANY($1)`, hashes).Scan(&hits))
	require.Zero(t, hits)
	for _, hash := range hashes[:300] {
		_, err := r.Open(context.Background(), hash)
		require.ErrorIs(t, err, doctorlink.ErrUnavailable)
	}

	// The control: the one real identifier does open, so the search above could have found a link.
	real, ok := securetoken.ParseToken(token)
	require.True(t, ok)
	opened, err := r.Open(context.Background(), real)
	require.NoError(t, err)
	require.Equal(t, f.childID, opened.ChildID)
	require.Equal(t, link.ExpiresAt.Unix(), opened.ExpiresAt.Unix())
}
