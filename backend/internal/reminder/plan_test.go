package reminder_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
)

// planNode is the part of EXPLAIN (FORMAT JSON) this test looks at.
type planNode struct {
	Type     string     `json:"Node Type"`
	Relation string     `json:"Relation Name"`
	Index    string     `json:"Index Cond"`
	Recheck  string     `json:"Recheck Cond"`
	Plans    []planNode `json:"Plans"`
}

func (n planNode) walksAll(relation string) bool {
	// A scan with no condition reads it all, by its table or by a whole index.
	if n.Relation == relation && n.Index == "" && n.Recheck == "" {
		return true
	}
	for _, p := range n.Plans {
		if p.walksAll(relation) {
			return true
		}
	}
	return false
}

// specs/115, RF-002: none of the three claims walks the whole table of accounts. Thousands of families with a few hundred
// things due are seeded and analyzed inside a transaction that is rolled back; EXPLAIN does not run the statement.
func TestClaims_DoNotWalkEveryAccount(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	now := uniqueNow()
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()

	marker := "plan." + uuid.NewString()
	seed := func(sql string, args ...any) {
		t.Helper()
		_, err := tx.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	seed(`INSERT INTO accounts (first_name, last_name, email, plan)
		SELECT 'Plan', 'Prueba', $1::text || g || '@example.com', 'paid' FROM generate_series(1, 20000) g`, marker)
	seed(`CREATE TEMP TABLE planned ON COMMIT DROP AS
		SELECT id AS account_id, gen_random_uuid() AS child_id, gen_random_uuid() AS consultation_id, gen_random_uuid() AS medication_id,
		       gen_random_uuid() AS routine_id, gen_random_uuid() AS appointment_id
		FROM accounts WHERE email LIKE '` + marker + `%' LIMIT 3000`)
	seed(`INSERT INTO children (id, account_id, first_name, last_name, birth_date) SELECT child_id, account_id, 'Hijo', 'Prueba', '2020-01-01' FROM planned`)
	seed(`INSERT INTO reminder_devices (account_id, endpoint, p256dh, auth) SELECT account_id, 'https://push.example.com/' || account_id, 'p', 'a' FROM planned`)
	seed(`INSERT INTO consultations (id, child_id, doctor_name, consult_date, photo) SELECT consultation_id, child_id, 'Dra. López', CURRENT_DATE, '\x00' FROM planned`)
	seed(`INSERT INTO medications (id, consultation_id, name, frequency_hours, duration_days, start_time) SELECT medication_id, consultation_id, 'A', 8, 1, '08:00' FROM planned`)
	seed(`INSERT INTO supplement_routines (id, account_id, child_id, name, period, times, first_date, utc_offset_minutes, generated_until, created_by_account_id)
		SELECT routine_id, account_id, child_id, 'V', 'daily', ARRAY['08:00']::time[], CURRENT_DATE, 0, now(), account_id FROM planned`)
	seed(`INSERT INTO consultation_appointments (id, consultation_id, child_id, account_id, starts_at, utc_offset_minutes, status, created_by_account_id)
		SELECT appointment_id, consultation_id, child_id, account_id, $1::timestamptz + interval '2 hours', 0, 'scheduled', account_id FROM planned`, now)
	// 300 of each due, the rest far from the window.
	seed(`INSERT INTO doses (medication_id, scheduled_at)
		SELECT medication_id, $1::timestamptz - CASE WHEN n <= 300 THEN interval '5 minutes' ELSE interval '30 days' END
		FROM (SELECT *, row_number() OVER () AS n FROM planned) p`, now)
	seed(`INSERT INTO supplement_doses (routine_id, scheduled_at)
		SELECT routine_id, $1::timestamptz - CASE WHEN n <= 300 THEN interval '5 minutes' ELSE interval '30 days' END
		FROM (SELECT *, row_number() OVER () AS n FROM planned) p`, now)
	seed(`INSERT INTO appointment_notices (appointment_id, kind, lead_minutes, fire_at, created_at)
		SELECT appointment_id, 'before', 120, $1::timestamptz - CASE WHEN n <= 300 THEN interval '2 minutes' ELSE interval '30 days' END, $1::timestamptz - interval '60 days'
		FROM (SELECT *, row_number() OVER () AS n FROM planned) p`, now)
	seed(`ANALYZE accounts, account_deletions, appointment_notices, appointment_notice_reminders, children, consultation_appointments, consultations,
		dose_reminders, doses, family_members, medications, own_consultation_reminder_optins, reminder_devices, supplement_dose_reminders,
		supplement_doses, supplement_muted, supplement_routines`)

	for name, sql := range reminder.ClaimStatements() {
		t.Run(name, func(t *testing.T) {
			var raw []byte
			require.NoError(t, tx.QueryRow(ctx, "EXPLAIN (FORMAT JSON) "+sql, now, window.Seconds()).Scan(&raw))
			var out []struct{ Plan planNode }
			require.NoError(t, json.Unmarshal(raw, &out))
			require.False(t, out[0].Plan.walksAll("accounts"), "walks every account:\n%s", raw)
		})
	}
}
