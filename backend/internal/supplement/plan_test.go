package supplement_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
)

// planNode is the part of EXPLAIN (FORMAT JSON) this test looks at.
type planNode struct {
	Type     string     `json:"Node Type"`
	Relation string     `json:"Relation Name"`
	Index    string     `json:"Index Name"`
	Plans    []planNode `json:"Plans"`
}

func (n planNode) walk(visit func(planNode)) {
	visit(n)
	for _, p := range n.Plans {
		p.walk(visit)
	}
}

// specs/115: the lists of routines of a child and of a person use an index, not a walk through the whole table. The data is
// seeded and analyzed inside a transaction that is rolled back.
func TestListRoutines_DoNotWalkTheWholeTable(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()

	var accountID, childID uuid.UUID
	marker := "plan." + uuid.NewString()
	_, err = tx.Exec(ctx, `
		INSERT INTO accounts (first_name, last_name, email, plan)
		SELECT 'Plan', 'Prueba', $1::text || g || '@example.com', 'free' FROM generate_series(1, 3000) g`, marker)
	require.NoError(t, err)
	_, err = tx.Exec(ctx, `
		INSERT INTO children (account_id, first_name, last_name, birth_date)
		SELECT id, 'Hijo', 'Prueba', '2020-01-01' FROM accounts WHERE email LIKE $1 || '%'`, marker)
	require.NoError(t, err)
	// Paused, ended and active ones, of the child and of the person: the partial indexes of the active ones do not serve.
	_, err = tx.Exec(ctx, `
		INSERT INTO supplement_routines (account_id, child_id, name, period, times, first_date, utc_offset_minutes, status, paused_at, ended_at, generated_until, created_by_account_id)
		SELECT c.account_id, CASE WHEN own THEN NULL ELSE c.id END, 'Vitamina', 'daily', ARRAY['08:00']::time[], current_date, 0, s,
		       CASE WHEN s = 'paused' THEN now() END, CASE WHEN s = 'ended' THEN now() END, now(), c.account_id
		FROM children c
		CROSS JOIN unnest(ARRAY['active', 'paused', 'ended']) s
		CROSS JOIN unnest(ARRAY[false, true]) own
		WHERE c.account_id IN (SELECT id FROM accounts WHERE email LIKE $1 || '%')`, marker)
	require.NoError(t, err)
	require.NoError(t, tx.QueryRow(ctx, `
		SELECT c.account_id, c.id FROM children c JOIN accounts a ON a.id = c.account_id WHERE a.email LIKE $1 || '%' LIMIT 1`, marker).Scan(&accountID, &childID))
	_, err = tx.Exec(ctx, `ANALYZE accounts, children, supplement_routines`)
	require.NoError(t, err)

	byChild, byAccount := supplement.ListStatements()
	for _, c := range []struct {
		name, sql, index string
		owner            uuid.UUID
	}{
		{"by child", byChild, "idx_supplement_routines_child_kind", childID},
		{"by account", byAccount, "idx_supplement_routines_account_kind", accountID},
	} {
		t.Run(c.name, func(t *testing.T) {
			var raw []byte
			require.NoError(t, tx.QueryRow(ctx, "EXPLAIN (FORMAT JSON) "+c.sql, c.owner, "supplement").Scan(&raw))
			var out []struct{ Plan planNode }
			require.NoError(t, json.Unmarshal(raw, &out))
			var indexes []string
			out[0].Plan.walk(func(n planNode) {
				require.False(t, n.Type == "Seq Scan" && n.Relation == "supplement_routines", "walks the whole table:\n%s", raw)
				indexes = append(indexes, n.Index)
			})
			require.Contains(t, indexes, c.index)
		})
	}
}
