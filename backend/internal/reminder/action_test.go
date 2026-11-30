package reminder_test

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/reminder"
)

// specs/085-tomada-desde-el-aviso: the screen of a tapped reminder reads the state of ITS dose and marks it with the reminder's own
// permission.

func stateOf(t *testing.T, repo *reminder.Repository, dose uuid.UUID, device reminder.Device, now time.Time) reminder.DoseState {
	t.Helper()
	state, err := repo.DoseStateByAction(context.Background(), dose, device.ID, now)
	require.NoError(t, err)
	return state
}

func TestDoseStateByAction_DerivesTheStatusWithTheServersClock(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	device := ready(t, f, repo, now)

	// The medication is every 8 hours: before its time it is pending, then due, then «sin registrar» when the next one comes.
	dose := f.dose(t, pool, now.Add(time.Hour), false)
	require.Equal(t, "pending", stateOf(t, repo, dose, device, now).Status)
	require.Equal(t, "due", stateOf(t, repo, dose, device, now.Add(time.Hour)).Status)
	require.Equal(t, "due", stateOf(t, repo, dose, device, now.Add(9*time.Hour-time.Second)).Status)
	require.Equal(t, "unregistered", stateOf(t, repo, dose, device, now.Add(9*time.Hour)).Status)

	got := stateOf(t, repo, dose, device, now)
	require.Equal(t, "medication", got.Kind)
	require.True(t, got.ScheduledAt.Equal(now.Add(time.Hour)))
	require.Nil(t, got.TakenBy)
	require.False(t, got.Mine)
}

func TestDoseStateByAction_ATreatmentEndedEarlyCancelsTheDosesAfterIt(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	device := ready(t, f, repo, now)
	before := f.dose(t, pool, now.Add(-time.Hour), false)
	after := f.dose(t, pool, now.Add(time.Hour), false)
	_, err := pool.Exec(context.Background(), `UPDATE medications SET ended_at = $1 WHERE id = $2`, now, f.medicationID)
	require.NoError(t, err)

	require.Equal(t, "canceled", stateOf(t, repo, after, device, now).Status)
	require.Equal(t, "due", stateOf(t, repo, before, device, now).Status, "what had already come keeps its status")
}

func TestDoseStateByAction_SaysWhoMarkedItAndWhetherItWasTheSameDevice(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	owner := ready(t, f, repo, now)
	luis := f.addMember(t, pool, "tutor", "active", nil)
	luisDevice := ready(t, luis, repo, now)
	dose := f.dose(t, pool, now.Add(-time.Minute), false)

	marked, err := repo.MarkTakenByAction(context.Background(), dose, luisDevice.ID, now)
	require.NoError(t, err)
	require.Equal(t, "taken", marked.Status)
	require.True(t, marked.Mine)
	require.Equal(t, "Luis", marked.TakenBy.Name)
	require.WithinDuration(t, time.Now(), marked.TakenBy.At, time.Minute)

	seenByOwner := stateOf(t, repo, dose, owner, now)
	require.Equal(t, "taken", seenByOwner.Status)
	require.False(t, seenByOwner.Mine, "marked by someone else")
	require.Equal(t, "Luis", seenByOwner.TakenBy.Name)

	// The owner marking too: the first mark wins, nothing changes and the answer says it was Luis'.
	again, err := repo.MarkTakenByAction(context.Background(), dose, owner.ID, now)
	require.NoError(t, err)
	require.False(t, again.Mine)
	require.Equal(t, "Luis", again.TakenBy.Name)
	author, _ := doseAuthor(t, pool, dose)
	require.Equal(t, luis.accountID, *author)
}

func TestMarkTakenByAction_ACanceledDoseIsRefusedAndASinRegistrarOneIsMarked(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	device := ready(t, f, repo, now)
	canceled := f.dose(t, pool, now.Add(time.Hour), false)
	unregistered := f.dose(t, pool, now.Add(-10*time.Hour), false)
	_, err := pool.Exec(context.Background(), `UPDATE medications SET ended_at = $1 WHERE id = $2`, now, f.medicationID)
	require.NoError(t, err)

	_, err = repo.MarkTakenByAction(context.Background(), canceled, device.ID, now)
	require.ErrorIs(t, err, reminder.ErrDoseNotMarkable)
	require.False(t, doseTaken(t, pool, canceled))

	state, err := repo.MarkTakenByAction(context.Background(), unregistered, device.ID, now)
	require.NoError(t, err)
	require.Equal(t, "taken", state.Status)
	require.True(t, doseTaken(t, pool, unregistered))
}

func TestDoseStateByAction_ARoutineDoseKnowsItsKindAndItsNextDose(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	device := ready(t, f, repo, now)
	routine := f.routine(t, pool, "active")
	first := supplementDose(t, pool, routine, now.Add(-2*time.Hour), false)
	_ = supplementDose(t, pool, routine, now.Add(-time.Hour), false)

	got := stateOf(t, repo, first, device, now)
	require.Equal(t, "supplement", got.Kind)
	require.Equal(t, "unregistered", got.Status, "the routine's next dose already came")

	marked, err := repo.MarkTakenByAction(context.Background(), first, device.ID, now)
	require.NoError(t, err)
	require.Equal(t, "taken", marked.Status)
	require.True(t, marked.Mine)
	require.Equal(t, "Ana", marked.TakenBy.Name)

	_, err = pool.Exec(context.Background(), `UPDATE supplement_routines SET kind = 'activity', activity_type = 'habits', period = 'window', times = '{}', window_start = '08:00', window_end = '09:00', interval_minutes = 30 WHERE id = $1`, routine)
	require.NoError(t, err)
	require.Equal(t, "activity", stateOf(t, repo, first, device, now).Kind)
}

func TestDoseStateByAction_IsRefusedToWhoCannotMarkIt(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	ctx := context.Background()
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	device := ready(t, f, repo, now)
	stranger := ready(t, newFamily(t, pool, nil), repo, now)
	dose := f.dose(t, pool, now, false)

	_, err := repo.DoseStateByAction(ctx, dose, stranger.ID, now)
	require.ErrorIs(t, err, reminder.ErrInvalidActionToken, "a device of another family")
	_, err = repo.DoseStateByAction(ctx, uuid.New(), device.ID, now)
	require.ErrorIs(t, err, reminder.ErrInvalidActionToken, "an unknown dose")
	require.NoError(t, repo.DeactivateByID(ctx, device.ID))
	_, err = repo.DoseStateByAction(ctx, dose, device.ID, now)
	require.ErrorIs(t, err, reminder.ErrInvalidActionToken, "a device turned off")
}

func TestDoseStateByAction_OfAChildPhoneIsMarkedInTheChildsNameAndOnlyForItsDoses(t *testing.T) {
	pool := testPool(t)
	repo := reminder.NewRepository(pool)
	ctx := context.Background()
	now := uniqueNow()
	f := newFamily(t, pool, nil)
	other := newFamily(t, pool, nil)
	_, device := phone(t, pool, repo, f, now, nil)
	mine := f.dose(t, pool, now.Add(-time.Minute), false)
	sup := supplementDose(t, pool, f.routine(t, pool, "active"), now.Add(-time.Minute), false)
	theirs := other.dose(t, pool, now.Add(-time.Minute), false)

	require.Equal(t, "due", stateOf(t, repo, mine, device, now).Status)
	_, err := repo.DoseStateByAction(ctx, theirs, device.ID, now)
	require.ErrorIs(t, err, reminder.ErrInvalidActionToken)

	for _, dose := range []uuid.UUID{mine, sup} {
		marked, err := repo.MarkTakenByAction(ctx, dose, device.ID, now)
		require.NoError(t, err)
		require.True(t, marked.Mine)
		require.Equal(t, "Mateo", marked.TakenBy.Name, "the phone's mark carries the child's name")
	}

	// A parent seeing what the child's phone marked: «por Mateo», not theirs.
	parent := ready(t, f, repo, now)
	seen := stateOf(t, repo, mine, parent, now)
	require.False(t, seen.Mine)
	require.Equal(t, "Mateo", seen.TakenBy.Name)
}

func TestDoseStateByAction_ConnectionErrorsAreNotTokenErrors(t *testing.T) {
	repo := reminder.NewRepository(closedPool(t))
	_, err := repo.DoseStateByAction(context.Background(), uuid.New(), uuid.New(), time.Now())
	require.Error(t, err)
	require.NotErrorIs(t, err, reminder.ErrInvalidActionToken)
}

func TestHandler_ActionStatus(t *testing.T) {
	router, repo := newRouter(t, testConfig)
	pool := testPool(t)
	f := newFamily(t, pool, nil)
	device := f.device(t, repo, uniqueEndpoint())
	dose := f.dose(t, pool, time.Now(), false)
	token := reminder.SignActionToken(testConfig.ActionSecret, dose, device.ID, time.Now().Add(time.Hour))

	rec := call(t, router, http.MethodPost, "/reminders/actions/status", `{"token":"`+token+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "due", body["status"])
	require.Equal(t, "medication", body["kind"])
	require.Contains(t, body, "scheduledAt")
	require.Nil(t, body["takenBy"])
	require.Equal(t, false, body["mine"])
	require.ElementsMatch(t, []string{"status", "kind", "scheduledAt", "takenBy", "mine"}, keysOf(body), "no medication, child or consultation")
	require.False(t, doseTaken(t, pool, dose), "reading never marks")

	for name, c := range map[string]struct {
		body   string
		status int
	}{
		"malformed json": {`nope`, http.StatusBadRequest},
		"no token":       {`{}`, http.StatusBadRequest},
		"forged":         {`{"token":"x.y"}`, http.StatusForbidden},
		"expired":        {`{"token":"` + reminder.SignActionToken(testConfig.ActionSecret, dose, device.ID, time.Now().Add(-time.Minute)) + `"}`, http.StatusForbidden},
	} {
		require.Equal(t, c.status, call(t, router, http.MethodPost, "/reminders/actions/status", c.body).Code, name)
	}

	// A refused token is something anyone can send: it is never written to error_logs (specs/037), and no row has the token.
	var refused int
	require.NoError(t, pool.QueryRow(context.Background(),
		`SELECT count(*) FROM error_logs WHERE endpoint LIKE '%/reminders/actions/status' AND http_status = 403 AND created_at > now() - interval '1 minute'`).Scan(&refused))
	require.Zero(t, refused)
}

func TestHandler_MarkTaken_AnswersTheStateAndRefusesACanceledDose(t *testing.T) {
	router, repo := newRouter(t, testConfig)
	pool := testPool(t)
	f := newFamily(t, pool, nil)
	device := f.device(t, repo, uniqueEndpoint())
	dose := f.dose(t, pool, time.Now(), false)
	token := reminder.SignActionToken(testConfig.ActionSecret, dose, device.ID, time.Now().Add(time.Hour))

	rec := call(t, router, http.MethodPost, "/reminders/actions/taken", `{"token":"`+token+`"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "taken", body["status"])
	require.Equal(t, true, body["mine"])
	require.Equal(t, "Ana", body["takenBy"].(map[string]any)["name"])

	canceled := f.dose(t, pool, time.Now().Add(24*time.Hour), false)
	_, err := pool.Exec(context.Background(), `UPDATE medications SET ended_at = now() WHERE id = $1`, f.medicationID)
	require.NoError(t, err)
	token = reminder.SignActionToken(testConfig.ActionSecret, canceled, device.ID, time.Now().Add(time.Hour))
	rec = call(t, router, http.MethodPost, "/reminders/actions/taken", `{"token":"`+token+`"}`)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), `"dose_not_markable"`)
	require.False(t, doseTaken(t, pool, canceled))
}

func keysOf(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}
