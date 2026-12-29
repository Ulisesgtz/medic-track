// Package lockorder_test guards the lock order around the account row (bugfix: deadlock-candado-de-la-cuenta).
//
// Writing a row that names an account asks FOR KEY SHARE of that account (the *_account_id foreign keys). So an operation
// that locks the account and then wants another row deadlocks (40P01) with one that holds that row and writes such a key,
// unless the account is locked FOR NO KEY UPDATE. Each case forces that moment: a transaction holds the other row, the
// real operation is started and seen waiting for it, and only then does the holder write.
package lockorder_test

import (
	"context"
	"crypto/rand"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/accountdeletion"
	"github.com/Ulisesgtz/medic-track/backend/internal/appointment"
	"github.com/Ulisesgtz/medic-track/backend/internal/childdevice"
	"github.com/Ulisesgtz/medic-track/backend/internal/childmerge"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/family"
	"github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"
	"github.com/Ulisesgtz/medic-track/backend/internal/supplement"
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

// world is a paid account with a child, a consultation, a medication, an appointment with a notice and a child-phone link,
// plus a second paid account (member) with its own child.
type world struct {
	pool                                                    *pgxpool.Pool
	acc, child, member, memberChild, cons, own, med, ownMed uuid.UUID
	appt, notice, link, invitation                          uuid.UUID
	email                                                   string
	token                                                   []byte
}

func newAccount(t *testing.T, pool *pgxpool.Pool) *account.Account {
	t.Helper()
	a := &account.Account{FirstName: "Ana", LastName: "Prueba", Email: "lockorder." + uuid.NewString() + "@example.com", Plan: account.PlanPaid,
		Children: []account.Child{{FirstName: "Hijo", LastName: "Prueba", BirthDate: time.Date(2021, 3, 1, 0, 0, 0, 0, time.UTC)}}}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), a))
	return a
}

func newWorld(ctx context.Context, t *testing.T, pool *pgxpool.Pool) *world {
	t.Helper()
	insert := func(query string, args ...any) uuid.UUID {
		var id uuid.UUID
		require.NoError(t, pool.QueryRow(ctx, query, args...).Scan(&id))
		return id
	}
	a, m := newAccount(t, pool), newAccount(t, pool)
	w := &world{pool: pool, acc: a.ID, child: a.Children[0].ID, member: m.ID, memberChild: m.Children[0].ID, email: m.Email, token: newHash(t)}
	const consultation = `INSERT INTO consultations (child_id, account_id, doctor_name, consult_date, photo) VALUES ($1, $2, 'Dra. X', current_date, '\x00') RETURNING id`
	const medication = `INSERT INTO medications (consultation_id, name, kind, indication) VALUES ($1, 'Motrin', 'as_needed', 'fiebre') RETURNING id`
	w.cons, w.own = insert(consultation, w.child, w.acc), insert(consultation, nil, w.acc)
	w.med, w.ownMed = insert(medication, w.cons), insert(medication, w.own)
	var err error
	w.appt, err = appointment.NewRepository(pool).CreateForChild(ctx, w.child, newAppointment(), w.acc)
	require.NoError(t, err)
	w.notice = insert(`INSERT INTO appointment_notices (appointment_id, kind, lead_minutes, fire_at) VALUES ($1, 'before', 60, now()) RETURNING id`, w.appt)
	w.link = insert(`INSERT INTO child_device_links (child_id, account_id, name, created_by_account_id, status, expires_at, token_hash)
		VALUES ($1, $2, 'Tel', $2, 'pending', now() + interval '1 day', $3) RETURNING id`, w.child, w.acc, newHash(t))
	return w
}

func newHash(t *testing.T) []byte {
	t.Helper()
	b := make([]byte, 32)
	_, err := rand.Read(b)
	require.NoError(t, err)
	return b
}

func newAppointment() appointment.Normalized {
	return appointment.Normalized{StartsAt: time.Now().Add(72 * time.Hour), Doctor: "Dra. X"}
}

// statement is one SQL statement of the holder, built from the world of the case.
type statement func(*world) (string, []any)

func exec(ctx context.Context, tx pgx.Tx, w *world, s statement) error {
	query, args := s(w)
	_, err := tx.Exec(ctx, query, args...)
	return err
}

// hold opens a transaction that runs s and keeps its locks.
func hold(ctx context.Context, t *testing.T, w *world, s statement) pgx.Tx {
	t.Helper()
	tx, err := w.pool.Begin(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	require.NoError(t, exec(ctx, tx, w, s))
	return tx
}

// start runs f aside; its error arrives on the channel.
func start(f func() error) <-chan error {
	done := make(chan error, 1)
	go func() { done <- f() }()
	return done
}

// waitQueued waits until n backends are waiting, directly or behind one another, for the holder. An operation that ends
// without having waited fails the test: the case would not be testing anything.
func waitQueued(ctx context.Context, t *testing.T, w *world, holder pgx.Tx, n int, done ...<-chan error) {
	t.Helper()
	const queued = `
		WITH RECURSIVE queued(pid) AS (
			SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))
			UNION
			SELECT a.pid FROM pg_stat_activity a JOIN queued q ON q.pid = ANY(pg_blocking_pids(a.pid))
		)
		SELECT count(*) FROM queued`
	deadline := time.Now().Add(10 * time.Second)
	for {
		var got int
		require.NoError(t, w.pool.QueryRow(ctx, queued, int32(holder.Conn().PgConn().PID())).Scan(&got))
		if got >= n {
			return
		}
		for _, d := range done {
			select {
			case err := <-d:
				require.FailNow(t, "the operation ended without waiting for the holder", "error: %v", err)
			default:
			}
		}
		require.True(t, time.Now().Before(deadline), "the operation never waited for the holder")
		time.Sleep(10 * time.Millisecond)
	}
}

func count(ctx context.Context, t *testing.T, w *world, query string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, w.pool.QueryRow(ctx, query, args...).Scan(&n))
	return n
}

// deadlockCase: the holder runs `holds`, `operation` starts and waits for it, the holder runs `thenWrites` and commits.
type deadlockCase struct {
	name       string
	setup      func(context.Context, *testing.T, *world)
	holds      statement
	thenWrites statement
	operation  func(context.Context, *world) error
	// verify checks that what both sides wrote stayed.
	verify func(context.Context, *testing.T, *world)
}

func (c deadlockCase) run(t *testing.T, pool *pgxpool.Pool) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	w := newWorld(ctx, t, pool)
	if c.setup != nil {
		c.setup(ctx, t, w)
	}
	holder := hold(ctx, t, w, c.holds)
	done := start(func() error { return c.operation(ctx, w) })
	waitQueued(ctx, t, w, holder, 1, done)

	writeErr := exec(ctx, holder, w, c.thenWrites)
	if writeErr == nil {
		writeErr = holder.Commit(ctx)
	} else {
		_ = holder.Rollback(ctx)
	}
	operationErr := <-done
	require.NoError(t, writeErr, "the holder's write")
	require.NoError(t, operationErr, "the operation")
	c.verify(ctx, t, w)
}

func runCases(t *testing.T, cases []deadlockCase) {
	pool := testPool(t)
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) { c.run(t, pool) })
	}
}

// wrote checks that `query` (with the arguments `args` takes from the world) counts exactly one row.
func wrote(query string, args func(*world) []any) func(context.Context, *testing.T, *world) {
	return func(ctx context.Context, t *testing.T, w *world) {
		t.Helper()
		require.Equal(t, 1, count(ctx, t, w, query, args(w)...), query)
	}
}

func both(checks ...func(context.Context, *testing.T, *world)) func(context.Context, *testing.T, *world) {
	return func(ctx context.Context, t *testing.T, w *world) {
		t.Helper()
		for _, check := range checks {
			check(ctx, t, w)
		}
	}
}

func byChild(w *world) []any   { return []any{w.child} }
func byAccount(w *world) []any { return []any{w.acc} }

// joins makes `who` an active tutor of the family of `owner`.
func joins(ctx context.Context, t *testing.T, w *world, owner, who uuid.UUID) {
	t.Helper()
	_, err := w.pool.Exec(ctx, `INSERT INTO family_members (family_account_id, account_id, role, invited_by_account_id) VALUES ($1, $2, 'tutor', $1)`, owner, who)
	require.NoError(t, err)
}

func inviteChild(ctx context.Context, w *world) error {
	_, err := family.NewRepository(w.pool).CreateInvitation(ctx, w.acc, w.acc, w.email, family.RoleChild, &w.child, w.token, family.EmailRequest{})
	return err
}

// The holder is writing on the child: it has the child's row and then writes a measurement, which names the account.
func TestAWriteOnTheChildDoesNotDeadlockWithTheAccountLock(t *testing.T) {
	childLock := func(w *world) (string, []any) {
		return `SELECT 1 FROM children WHERE id = $1 FOR UPDATE`, []any{w.child}
	}
	measurement := func(w *world) (string, []any) {
		return `INSERT INTO growth_measurements (child_id, account_id, measured_on, weight_kg, created_by_account_id) VALUES ($1, $2, current_date, 12, $2)`,
			[]any{w.child, w.acc}
	}
	measured := wrote(`SELECT count(*) FROM growth_measurements WHERE child_id = $1`, byChild)
	of := func(name string, setup func(context.Context, *testing.T, *world), operation func(context.Context, *world) error,
		changed func(context.Context, *testing.T, *world)) deadlockCase {
		return deadlockCase{name, setup, childLock, measurement, operation, both(measured, changed)}
	}
	runCases(t, []deadlockCase{
		of("supplement create", nil, func(ctx context.Context, w *world) error {
			routine := supplement.Routine{Name: "D3", Period: supplement.PeriodDaily, Times: []string{"08:00"}, FirstDate: time.Now().Format("2006-01-02")}
			_, err := supplement.NewRepository(w.pool).Create(ctx, w.child, routine, w.acc)
			return err
		}, wrote(`SELECT count(*) FROM supplement_routines WHERE child_id = $1`, byChild)),
		of("appointment create for a child", nil, func(ctx context.Context, w *world) error {
			_, err := appointment.NewRepository(w.pool).CreateForChild(ctx, w.child, newAppointment(), w.acc)
			return err
		}, func(ctx context.Context, t *testing.T, w *world) {
			require.Equal(t, 2, count(ctx, t, w, `SELECT count(*) FROM consultation_appointments WHERE child_id = $1`, w.child))
		}),
		of("child device create", nil, func(ctx context.Context, w *world) error {
			_, _, err := childdevice.NewRepository(w.pool).Create(ctx, w.child, w.acc, "Otro", time.Now())
			return err
		}, wrote(`SELECT count(*) FROM child_device_links WHERE child_id = $1 AND name = 'Otro'`, byChild)),
		of("hide children", func(ctx context.Context, t *testing.T, w *world) { joins(ctx, t, w, w.member, w.acc) },
			func(ctx context.Context, w *world) error {
				return account.NewRepository(w.pool).SetHiddenChildren(ctx, w.acc, []uuid.UUID{w.child})
			}, wrote(`SELECT count(*) FROM children WHERE id = $1 AND hidden_at IS NOT NULL`, byChild)),
		of("merge children", func(ctx context.Context, t *testing.T, w *world) { joins(ctx, t, w, w.acc, w.member) },
			func(ctx context.Context, w *world) error {
				_, err := childmerge.NewRepository(w.pool).Merge(ctx, w.member, childmerge.PairInput{OwnChildID: w.memberChild, FamilyChildID: w.child})
				return err
			}, wrote(`SELECT count(*) FROM child_merges WHERE target_child_id = $1`, byChild)),
		of("invite with the child role", nil, inviteChild,
			wrote(`SELECT count(*) FROM family_invitations WHERE family_account_id = $1 AND status = 'pending'`, byAccount)),
		of("accept an invitation with the child role", func(ctx context.Context, t *testing.T, w *world) { require.NoError(t, inviteChild(ctx, w)) },
			func(ctx context.Context, w *world) error {
				_, err := family.NewRepository(w.pool).Accept(ctx, w.token, w.member, w.email)
				return err
			}, wrote(`SELECT count(*) FROM family_members WHERE child_id = $1 AND status = 'active'`, byChild)),
	})
}

// The holder is noting an «as needed» dose: it has the consultation's row and then writes who noted it.
func TestANotedDoseDoesNotDeadlockWithTheAccountLock(t *testing.T) {
	of := func(name string, consultation, medication func(*world) uuid.UUID, operation func(context.Context, *world) error,
		changed func(context.Context, *testing.T, *world)) deadlockCase {
		return deadlockCase{
			name: name,
			holds: func(w *world) (string, []any) {
				return `SELECT 1 FROM consultations WHERE id = $1 FOR UPDATE`, []any{consultation(w)}
			},
			thenWrites: func(w *world) (string, []any) {
				return `INSERT INTO as_needed_doses (medication_id, given_at, recorded_by_account_id) VALUES ($1, now(), $2)`, []any{medication(w), w.acc}
			},
			operation: operation,
			verify:    both(wrote(`SELECT count(*) FROM as_needed_doses WHERE recorded_by_account_id = $1`, byAccount), changed),
		}
	}
	cons := func(w *world) uuid.UUID { return w.cons }
	med := func(w *world) uuid.UUID { return w.med }
	runCases(t, []deadlockCase{
		of("appointment of the consultation", cons, med, func(ctx context.Context, w *world) error {
			_, err := appointment.NewRepository(w.pool).Create(ctx, w.cons, newAppointment(), w.acc)
			return err
		}, wrote(`SELECT count(*) FROM consultation_appointments WHERE consultation_id = $1`, func(w *world) []any { return []any{w.cons} })),
		of("doctor linked to the consultation", cons, med, func(ctx context.Context, w *world) error {
			_, _, err := doctors.NewRepository(w.pool).Create(ctx, w.acc, w.acc, doctors.Input{Name: "Dra. X"}, []uuid.UUID{w.cons}, nil)
			return err
		}, wrote(`SELECT count(*) FROM consultations WHERE id = $1 AND doctor_id IS NOT NULL`, func(w *world) []any { return []any{w.cons} })),
		of("own illness log entry of a consultation", func(w *world) uuid.UUID { return w.own }, func(w *world) uuid.UUID { return w.ownMed },
			func(ctx context.Context, w *world) error {
				note := "nota"
				entry := illnesslog.Cleaned{RecordedAt: time.Now(), Note: &note, ConsultationID: &w.own}
				_, err := illnesslog.NewRepository(w.pool).Create(ctx, illnesslog.PersonSubject(w.acc), w.acc, entry)
				return err
			}, wrote(`SELECT count(*) FROM illness_log_entries WHERE consultation_id = $1`, func(w *world) []any { return []any{w.own} })),
	})
}

func TestOtherRowsDoNotDeadlockWithTheAccountLock(t *testing.T) {
	runCases(t, []deadlockCase{
		{
			// The holder is silencing the appointment.
			name: "appointment status",
			holds: func(w *world) (string, []any) {
				return `SELECT 1 FROM consultation_appointments WHERE id = $1 FOR KEY SHARE`, []any{w.appt}
			},
			thenWrites: func(w *world) (string, []any) {
				return `INSERT INTO appointment_muted (appointment_id, account_id) VALUES ($1, $2)`, []any{w.appt, w.acc}
			},
			operation: func(ctx context.Context, w *world) error {
				return appointment.NewRepository(w.pool).SetStatus(ctx, w.appt, appointment.StatusDone, w.acc)
			},
			verify: both(
				wrote(`SELECT count(*) FROM appointment_muted WHERE account_id = $1`, byAccount),
				wrote(`SELECT count(*) FROM consultation_appointments WHERE id = $1 AND status = 'done'`, func(w *world) []any { return []any{w.appt} })),
		},
		{
			// The holder is sending the notice the edit is about to replace.
			name: "appointment edit while a notice is sent",
			holds: func(w *world) (string, []any) {
				return `SELECT 1 FROM appointment_notices WHERE id = $1 FOR KEY SHARE`, []any{w.notice}
			},
			thenWrites: func(w *world) (string, []any) {
				return `INSERT INTO appointment_notice_reminders (notice_id, account_id) VALUES ($1, $2)`, []any{w.notice, w.acc}
			},
			operation: func(ctx context.Context, w *world) error {
				n := newAppointment()
				n.Doctor = "Dr. Y"
				return appointment.NewRepository(w.pool).Update(ctx, w.appt, n)
			},
			verify: wrote(`SELECT count(*) FROM consultation_appointments WHERE id = $1 AND doctor_name = 'Dr. Y'`, func(w *world) []any { return []any{w.appt} }),
		},
		{
			// The holder is revoking the pending link that the new one of the same name replaces.
			name: "child device create while the link is revoked",
			holds: func(w *world) (string, []any) {
				return `SELECT 1 FROM child_device_links WHERE id = $1 FOR NO KEY UPDATE`, []any{w.link}
			},
			thenWrites: revokeLink,
			operation: func(ctx context.Context, w *world) error {
				_, _, err := childdevice.NewRepository(w.pool).Create(ctx, w.child, w.acc, "Tel", time.Now())
				return err
			},
			verify: both(
				wrote(`SELECT count(*) FROM child_device_links WHERE child_id = $1 AND status = 'revoked'`, byChild),
				wrote(`SELECT count(*) FROM child_device_links WHERE child_id = $1 AND status = 'pending'`, byChild)),
		},
		{
			name: "account deletion request while a link is revoked",
			holds: func(w *world) (string, []any) {
				return `SELECT 1 FROM child_device_links WHERE id = $1 FOR NO KEY UPDATE`, []any{w.link}
			},
			thenWrites: revokeLink,
			operation: func(ctx context.Context, w *world) error {
				service := accountdeletion.NewService(accountdeletion.NewRepository(w.pool), w.pool, nil, nil, nil, nil)
				_, err := service.Request(ctx, w.acc, accountdeletion.ConfirmWord, true)
				return err
			},
			verify: both(
				wrote(`SELECT count(*) FROM child_device_links WHERE child_id = $1 AND status = 'revoked'`, byChild),
				wrote(`SELECT count(*) FROM account_deletions WHERE account_id = $1`, byAccount)),
		},
	})
}

func revokeLink(w *world) (string, []any) {
	return `UPDATE child_device_links SET status = 'revoked', token_hash = NULL, revoked_at = now(), revoked_by_account_id = $2 WHERE id = $1`,
		[]any{w.link, w.acc}
}

// Resend and Accept, both real: a third transaction holds the owner account, the two queue for it in the order of the case,
// and it lets go. Whichever queued first wins, and the other finds no invitation; neither is a deadlock victim.
func TestResendAndAcceptOfOneInvitationDoNotDeadlock(t *testing.T) {
	pool := testPool(t)
	for _, resendFirst := range []bool{true, false} {
		name := "accept first"
		if resendFirst {
			name = "resend first"
		}
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			t.Cleanup(cancel)
			w := newWorld(ctx, t, pool)
			repo := family.NewRepository(pool)
			invitation, err := repo.CreateInvitation(ctx, w.acc, w.acc, w.email, family.RoleTutor, nil, w.token, family.EmailRequest{})
			require.NoError(t, err)
			holder := hold(ctx, t, w, func(w *world) (string, []any) { return `SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE`, []any{w.acc} })

			newToken := newHash(t)
			resend := func() error {
				_, err := repo.Resend(ctx, w.acc, invitation.ID, newToken, family.EmailRequest{})
				return err
			}
			accept := func() error {
				_, err := repo.Accept(ctx, w.token, w.member, w.email)
				return err
			}
			first, second := accept, resend
			if resendFirst {
				first, second = resend, accept
			}
			firstDone := start(first)
			waitQueued(ctx, t, w, holder, 1, firstDone)
			secondDone := start(second)
			waitQueued(ctx, t, w, holder, 2, firstDone, secondDone)
			require.NoError(t, holder.Commit(ctx))

			firstErr, secondErr := <-firstDone, <-secondDone
			require.NoError(t, firstErr)
			require.ErrorIs(t, secondErr, family.ErrInvitationNotFound)
			members := 1
			if resendFirst {
				members = 0
			}
			require.Equal(t, members, count(ctx, t, w, `SELECT count(*) FROM family_members WHERE family_account_id = $1 AND status = 'active'`, w.acc))
		})
	}
}

// Leaving a family shows the hidden children again, so hiding cannot slip in while the person is leaving: it waits for the
// membership and then finds it over.
func TestHidingChildrenWaitsForALeaveInProgress(t *testing.T) {
	pool := testPool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	w := newWorld(ctx, t, pool)
	joins(ctx, t, w, w.member, w.acc)
	leave := hold(ctx, t, w, func(w *world) (string, []any) {
		return `UPDATE family_members SET status = 'left', ended_at = now(), ended_by_account_id = $1 WHERE account_id = $1 AND status = 'active'`, []any{w.acc}
	})
	done := start(func() error { return account.NewRepository(pool).SetHiddenChildren(ctx, w.acc, []uuid.UUID{w.child}) })
	waitQueued(ctx, t, w, leave, 1, done)
	require.NoError(t, leave.Commit(ctx))

	require.ErrorIs(t, <-done, account.ErrNoFamilyToHideIn)
	require.Zero(t, count(ctx, t, w, `SELECT count(*) FROM children WHERE id = $1 AND hidden_at IS NOT NULL`, w.child))
}
