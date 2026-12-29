package consultation_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
)

// What is already in flight holds a row and only then asks FOR KEY SHARE of the owner's account (the foreign key of who
// marked or registered), while a change of the consultation holds that account and wants the row. Neither side may be a
// deadlock victim (40P01). Every case forces that order: no sleeps, no chance.

// inFlight is a transaction that already holds the rows that lockSQL locks.
func inFlight(ctx context.Context, t *testing.T, pool *pgxpool.Pool, lockSQL string, id uuid.UUID) pgx.Tx {
	t.Helper()
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	_, err = tx.Exec(ctx, lockSQL, id)
	require.NoError(t, err)
	return tx
}

// startBlocked runs change and returns once it is waiting for holder; the channel gives its result.
func startBlocked(ctx context.Context, t *testing.T, pool *pgxpool.Pool, holder pgx.Tx, change func(context.Context) error) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() { done <- change(ctx) }()
	require.Eventually(t, func() bool {
		var blocked bool
		err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)))`,
			int32(holder.Conn().PgConn().PID())).Scan(&blocked)
		return err == nil && blocked
	}, 5*time.Second, 10*time.Millisecond, "the change never waited")
	return done
}

func testContext(t *testing.T) context.Context {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	t.Cleanup(cancel)
	return ctx
}

// ownTreatment is the editor's own consultation of w.day, every dose of it unregistered by w.now.
func (w *editWorld) ownTreatment(t *testing.T) *consultation.Consultation {
	t.Helper()
	in := ownInput("Dr. Propio", "08:00")
	in.ConsultDate = w.day
	c, err := w.svc.CreateOwnConsultation(context.Background(), w.editor, in)
	require.NoError(t, err)
	return w.get(t, c.ID)
}

func TestMarkInFlight_DoesNotDeadlockWithAChangeOfTheConsultation(t *testing.T) {
	// Each case builds its consultation and answers the dose being marked and the change that meets it.
	type change = func(context.Context) error
	cases := []struct {
		name    string
		arrange func(t *testing.T, w *editWorld) (*consultation.Consultation, uuid.UUID, change)
		wantErr error
		check   func(t *testing.T, before, after *consultation.Consultation)
	}{
		{
			name: "edit that reschedules",
			arrange: func(t *testing.T, w *editWorld) (*consultation.Consultation, uuid.UUID, change) {
				c := w.consult(t, false)
				// A dose ahead that the new schedule (every 8 h) has too.
				var dose uuid.UUID
				for _, d := range c.Medications[0].Doses {
					if d.ScheduledAt.Equal(w.day.Add(4*24*time.Hour + 8*time.Hour)) {
						dose = d.ID
					}
				}
				require.NotEqual(t, uuid.Nil, dose)
				in := inputOf(c)
				in.Medications[0].FrequencyHours = 8
				return c, dose, func(ctx context.Context) error {
					_, err := w.svc.UpdateConsultation(ctx, c.ID, in, w.editor)
					return err
				}
			},
			check: func(t *testing.T, _, after *consultation.Consultation) {
				require.Equal(t, 8, after.Medications[0].FrequencyHours)
				seen := map[int64]bool{}
				for _, d := range after.Medications[0].Doses {
					require.False(t, seen[d.ScheduledAt.UnixMicro()], "two doses at %s", d.ScheduledAt)
					seen[d.ScheduledAt.UnixMicro()] = true
				}
			},
		},
		{
			name: "edit that removes the medication",
			arrange: func(t *testing.T, w *editWorld) (*consultation.Consultation, uuid.UUID, change) {
				c := w.consult(t, false,
					consultation.CreateMedicationInput{Name: "Amoxicilina", FrequencyHours: 6, DurationDays: 7, StartTime: strPtr("08:00")},
					consultation.CreateMedicationInput{Name: "Paracetamol", FrequencyHours: 8, DurationDays: 3, StartTime: strPtr("09:00")})
				doses := c.Medications[0].Doses
				in := inputOf(c)
				in.Medications = in.Medications[1:]
				return c, doses[len(doses)-1].ID, func(ctx context.Context) error {
					_, err := w.svc.UpdateConsultation(ctx, c.ID, in, w.editor)
					return err
				}
			},
			wantErr: consultation.ErrMedicationHasMarks,
			check: func(t *testing.T, before, after *consultation.Consultation) {
				require.Nil(t, after.EditedAt)
				require.Len(t, after.Medications, 2)
				for i, m := range before.Medications {
					require.Len(t, after.Medications[i].Doses, len(m.Doses))
				}
			},
		},
		{
			name: "extension of one's own treatment",
			arrange: func(t *testing.T, w *editWorld) (*consultation.Consultation, uuid.UUID, change) {
				c := w.ownTreatment(t)
				med := c.Medications[0]
				require.Positive(t, med.ExtendableDoses)
				return c, med.Doses[0].ID, func(ctx context.Context) error {
					_, err := w.svc.ExtendTreatment(ctx, c.ID, med.ID, med.ExtendableDoses)
					return err
				}
			},
			check: func(t *testing.T, before, after *consultation.Consultation) {
				med := before.Medications[0]
				require.Len(t, after.Medications[0].Doses, len(med.Doses)+med.ExtendableDoses)
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := newEditWorld(t, account.PlanPaid)
			before, dose, changeIt := tc.arrange(t, w)
			ctx := testContext(t)

			// The row lock the UPDATE of a mark takes.
			marker := inFlight(ctx, t, w.pool, `SELECT 1 FROM doses WHERE id = $1 FOR NO KEY UPDATE`, dose)
			done := startBlocked(ctx, t, w.pool, marker, changeIt)
			_, markErr := marker.Exec(ctx, `UPDATE doses SET taken = true, taken_by_account_id = $2, taken_at = now() WHERE id = $1`, dose, w.editor)
			if markErr == nil {
				markErr = marker.Commit(ctx)
			} else {
				_ = marker.Rollback(ctx)
			}

			changeErr := <-done
			require.NoError(t, markErr, "the mark")
			if tc.wantErr == nil {
				require.NoError(t, changeErr, "the change")
			} else {
				require.ErrorIs(t, changeErr, tc.wantErr)
			}
			var taken bool
			require.NoError(t, w.pool.QueryRow(ctx, `SELECT taken FROM doses WHERE id = $1`, dose).Scan(&taken), "the mark is never lost")
			require.True(t, taken, "the mark is never lost")
			tc.check(t, before, w.get(t, before.ID))
		})
	}
}

// A registration of an «en caso de» medication holds the consultation and only then writes who registered it.
func TestRegistrationInFlight_DoesNotDeadlockWithAnEdit(t *testing.T) {
	w := newGivenWorld(t)
	ctx := testContext(t)
	c, err := w.svc.GetConsultation(ctx, w.consultationID)
	require.NoError(t, err)
	in := inputOf(c)
	in.Notes = "editada"

	registering := inFlight(ctx, t, w.pool, `SELECT 1 FROM consultations WHERE id = $1 FOR UPDATE`, w.consultationID)
	done := startBlocked(ctx, t, w.pool, registering, func(ctx context.Context) error {
		_, err := w.svc.UpdateConsultation(ctx, w.consultationID, in, w.owner)
		return err
	})
	_, registerErr := registering.Exec(ctx, `INSERT INTO as_needed_doses (medication_id, given_at, recorded_by_account_id) VALUES ($1, now(), $2)`,
		w.medicationID, w.owner)
	if registerErr == nil {
		registerErr = registering.Commit(ctx)
	} else {
		_ = registering.Rollback(ctx)
	}

	editErr := <-done
	require.NoError(t, registerErr, "the registration")
	require.NoError(t, editErr, "the edit")
}

// What the account's lock is for stays: while one request of the account holds it, the next one waits.
func TestAccountLock_TheRequestsOfOneAccountStillTakeTurns(t *testing.T) {
	cases := []struct {
		name    string
		arrange func(t *testing.T, w *editWorld) func(context.Context) error
	}{
		{"create for a child", func(t *testing.T, w *editWorld) func(context.Context) error {
			return func(ctx context.Context) error {
				_, err := w.svc.CreateConsultation(ctx, w.childID, activeInput())
				return err
			}
		}},
		{"create one's own", func(t *testing.T, w *editWorld) func(context.Context) error {
			return func(ctx context.Context) error {
				_, err := w.svc.CreateOwnConsultation(ctx, w.editor, ownInput("Dr. Propio", "08:00"))
				return err
			}
		}},
		{"edit", func(t *testing.T, w *editWorld) func(context.Context) error {
			c := w.consult(t, false)
			return func(ctx context.Context) error {
				_, err := w.svc.UpdateConsultation(ctx, c.ID, inputOf(c), w.editor)
				return err
			}
		}},
		{"extend one's own", func(t *testing.T, w *editWorld) func(context.Context) error {
			c := w.ownTreatment(t)
			return func(ctx context.Context) error {
				_, err := w.svc.ExtendTreatment(ctx, c.ID, c.Medications[0].ID, 1)
				return err
			}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := newEditWorld(t, account.PlanPaid)
			request := tc.arrange(t, w)
			ctx := testContext(t)

			// What another request of the account takes.
			other := inFlight(ctx, t, w.pool, `SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE`, w.editor)
			done := startBlocked(ctx, t, w.pool, other, request)
			require.NoError(t, other.Commit(ctx))

			require.NoError(t, <-done)
		})
	}
}
