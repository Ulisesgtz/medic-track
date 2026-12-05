package doctors_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/consultation"
	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
	"github.com/Ulisesgtz/medic-track/backend/internal/errorlog"
	"github.com/Ulisesgtz/medic-track/backend/internal/httpx"
)

// specs/099-directorio-doctores: the family's directory against the real database.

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

type person struct {
	id    uuid.UUID
	child uuid.UUID
}

func newAccount(t *testing.T, pool *pgxpool.Pool, plan account.Plan) person {
	t.Helper()
	suffix := fmt.Sprintf("%d.%s", time.Now().UnixNano(), uuid.NewString()[:6])
	clerkID := "user_doctors_" + suffix
	acc := &account.Account{
		FirstName: "Ana", LastName: "Prueba", Email: "doctors." + suffix + "@example.com", Plan: plan, ClerkUserID: &clerkID,
		Children: []account.Child{{FirstName: "Hijo", LastName: "Prueba", BirthDate: time.Now().AddDate(-3, 0, 0)}},
	}
	require.NoError(t, account.NewRepository(pool).Create(context.Background(), acc))
	return person{id: acc.ID, child: acc.Children[0].ID}
}

func join(t *testing.T, pool *pgxpool.Pool, family, member person, role string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO family_members (family_account_id, account_id, role, invited_by_account_id)
		VALUES ($1, $2, $3, $1) RETURNING id`, family.id, member.id, role).Scan(&id))
	return id
}

func consultationOf(t *testing.T, pool *pgxpool.Pool, p person) uuid.UUID {
	t.Helper()
	start := "08:00"
	c, err := consultation.NewService(consultation.NewRepository(pool)).CreateConsultation(context.Background(), p.child, consultation.CreateConsultationInput{
		DoctorName: "Dra. López", ConsultDate: time.Now(), Photo: []byte("fake"),
		Medications: []consultation.CreateMedicationInput{{Name: "Amoxicilina", FrequencyHours: 8, DurationDays: 1, StartTime: &start}},
	})
	require.NoError(t, err)
	return c.ID
}

func appointmentOf(t *testing.T, pool *pgxpool.Pool, p person, consultationID uuid.UUID) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `
		INSERT INTO consultation_appointments (consultation_id, child_id, account_id, starts_at, utc_offset_minutes, created_by_account_id)
		VALUES ($1, $2, $3, now() + interval '3 days', 0, $3) RETURNING id`, consultationID, p.child, p.id).Scan(&id))
	return id
}

func doctorIDOf(t *testing.T, pool *pgxpool.Pool, table string, id uuid.UUID) *uuid.UUID {
	t.Helper()
	var got *uuid.UUID
	require.NoError(t, pool.QueryRow(context.Background(), `SELECT doctor_id FROM `+table+` WHERE id = $1`, id).Scan(&got))
	return got
}

func good(name string) doctors.Input {
	return doctors.Input{Name: name, Specialty: "Pediatra", Phones: []doctors.Phone{{Number: "33 1234 5678", Label: "Consultorio"}, {Number: "33 8765 4321"}},
		Place: "Hospital Ángeles", Address: "Av. Patria 1555", MapsURL: "https://maps.app.goo.gl/abc", Note: "tarda en contestar"}
}

func TestService_CRUDOrderAndTheDirectoryIsFreeForEveryPlan(t *testing.T) {
	pool := testPool(t)
	svc := doctors.NewService(doctors.NewRepository(pool))
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanFree) // no plan needed (Principio IV)
	tutor := newAccount(t, pool, account.PlanFree)

	for _, name := range []string{"Dr. Zúñiga", "Dra. Álvarez", "Béjar", "Dr Perez"} {
		_, _, err := svc.Create(ctx, owner.id, owner.id, doctors.Input{Name: name}, nil, nil)
		require.NoError(t, err)
	}
	d, linked, err := svc.Create(ctx, owner.id, tutor.id, good("Dra. Laura Méndez"), nil, nil)
	require.NoError(t, err)
	require.Equal(t, doctors.Linked{}, linked)
	require.Equal(t, "Dra. Laura Méndez", d.Name)
	require.Equal(t, "Pediatra", d.Specialty)
	require.Equal(t, []doctors.Phone{{Number: "33 1234 5678", Label: "Consultorio"}, {Number: "33 8765 4321"}}, d.Phones)
	require.Equal(t, "Ana", d.CreatedBy)
	require.Nil(t, d.UpdatedAt)

	list, err := svc.List(ctx, owner.id)
	require.NoError(t, err)
	var names []string
	for _, x := range list {
		names = append(names, x.Name)
	}
	require.Equal(t, []string{"Dra. Álvarez", "Béjar", "Dra. Laura Méndez", "Dr Perez", "Dr. Zúñiga"}, names, "alphabetical without Dr./Dra.")

	// A second one of the same family: nothing is merged for them.
	_, _, err = svc.Create(ctx, owner.id, owner.id, good("Dra. Laura Méndez"), nil, nil)
	require.NoError(t, err)

	edit := good("Dra. Laura Méndez R.")
	edit.Phones = []doctors.Phone{{Number: "+52 33 1111 2222"}}
	edit.Note = ""
	got, err := svc.Update(ctx, d.ID, owner.id, edit)
	require.NoError(t, err)
	require.Equal(t, "Dra. Laura Méndez R.", got.Name)
	require.Equal(t, []doctors.Phone{{Number: "+52 33 1111 2222"}}, got.Phones)
	require.Empty(t, got.Note)
	require.NotNil(t, got.UpdatedAt)
	require.Equal(t, "Ana", got.UpdatedBy)
	require.Equal(t, "Ana", got.CreatedBy)

	require.NoError(t, svc.Delete(ctx, d.ID))
	require.ErrorIs(t, svc.Delete(ctx, d.ID), doctors.ErrDoctorNotFound)
	_, err = svc.Get(ctx, d.ID)
	require.ErrorIs(t, err, doctors.ErrDoctorNotFound)
	_, err = svc.Update(ctx, d.ID, owner.id, edit)
	require.ErrorIs(t, err, doctors.ErrDoctorNotFound)

	_, _, err = svc.Create(ctx, owner.id, owner.id, doctors.Input{}, nil, nil)
	var verrs doctors.ValidationErrors
	require.ErrorAs(t, err, &verrs)
	_, err = svc.Update(ctx, d.ID, owner.id, doctors.Input{})
	require.ErrorAs(t, err, &verrs)

	other := newAccount(t, pool, account.PlanFree)
	empty, err := svc.List(ctx, other.id)
	require.NoError(t, err)
	require.Empty(t, empty, "another family's directory is its own")
}

func TestRepository_TheCapHoldsWithSimultaneousAdds(t *testing.T) {
	pool := testPool(t)
	svc := doctors.NewService(doctors.NewRepository(pool))
	ctx := context.Background()
	full := newAccount(t, pool, account.PlanFree)
	_, err := pool.Exec(ctx, `INSERT INTO family_doctors (account_id, name) SELECT $1, 'D' || g FROM generate_series(1, $2::int - 2) g`, full.id, doctors.MaxDoctors)
	require.NoError(t, err)

	var wg sync.WaitGroup
	errs := make([]error, 6)
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, _, errs[i] = svc.Create(ctx, full.id, full.id, doctors.Input{Name: fmt.Sprintf("Extra %d", i)}, nil, nil)
		}(i)
	}
	wg.Wait()
	var kept int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM family_doctors WHERE account_id = $1`, full.id).Scan(&kept))
	require.Equal(t, doctors.MaxDoctors, kept)
	limited := 0
	for _, e := range errs {
		if e != nil {
			require.ErrorIs(t, e, doctors.ErrLimit)
			limited++
		}
	}
	require.Equal(t, 4, limited)
}

func TestCreate_LinksOnlyWhatTheActorMayChangeOfThisFamilyWithoutADoctor(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	tutor := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, tutor, "tutor")
	caregiver := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, caregiver, "caregiver")
	stranger := newAccount(t, pool, account.PlanPaid)

	mine, mine2, theirs := consultationOf(t, pool, owner), consultationOf(t, pool, owner), consultationOf(t, pool, stranger)
	apptMine, apptTheirs := appointmentOf(t, pool, owner, mine), appointmentOf(t, pool, stranger, theirs)

	// A consultation that was already edited keeps its edit marks: linking is not editing.
	_, err := pool.Exec(ctx, `UPDATE consultations SET edited_at = now() - interval '1 day', edited_by_account_id = $2 WHERE id = $1`, mine, owner.id)
	require.NoError(t, err)
	var editedAt time.Time
	require.NoError(t, pool.QueryRow(ctx, `SELECT edited_at FROM consultations WHERE id = $1`, mine).Scan(&editedAt))

	// A Caregiver (Mark) links nothing.
	_, linked, err := repo.Create(ctx, owner.id, caregiver.id, doctors.Input{Name: "Dra. Cuidadora"}, []uuid.UUID{mine2}, []uuid.UUID{apptMine})
	require.NoError(t, err)
	require.Equal(t, doctors.Linked{}, linked)
	require.Nil(t, doctorIDOf(t, pool, "consultations", mine2))

	// A Tutor of a paid family (Full) links the family's, and not the stranger's.
	d, linked, err := repo.Create(ctx, owner.id, tutor.id, doctors.Input{Name: "Dr. Pérez"}, []uuid.UUID{mine, theirs, uuid.New()}, []uuid.UUID{apptMine, apptTheirs})
	require.NoError(t, err)
	require.Equal(t, doctors.Linked{Consultations: 1, Appointments: 1}, linked)
	require.Equal(t, &d.ID, doctorIDOf(t, pool, "consultations", mine))
	require.Equal(t, &d.ID, doctorIDOf(t, pool, "consultation_appointments", apptMine))
	require.Nil(t, doctorIDOf(t, pool, "consultations", theirs))
	require.Nil(t, doctorIDOf(t, pool, "consultation_appointments", apptTheirs))
	var after time.Time
	var by *uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `SELECT edited_at, edited_by_account_id FROM consultations WHERE id = $1`, mine).Scan(&after, &by))
	require.True(t, editedAt.Equal(after), "linking does not touch edited_at")
	require.Equal(t, &owner.id, by)

	// One that already has a valid doctor is not relinked.
	d2, linked, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Otro"}, []uuid.UUID{mine, mine2}, nil)
	require.NoError(t, err)
	require.Equal(t, 1, linked.Consultations)
	require.Equal(t, &d.ID, doctorIDOf(t, pool, "consultations", mine))
	require.Equal(t, &d2.ID, doctorIDOf(t, pool, "consultations", mine2))

	// Removing the doctor clears the links and keeps the name written.
	require.NoError(t, repo.Delete(ctx, d.ID))
	require.Nil(t, doctorIDOf(t, pool, "consultations", mine))
	require.Nil(t, doctorIDOf(t, pool, "consultation_appointments", apptMine))
	var name string
	require.NoError(t, pool.QueryRow(ctx, `SELECT doctor_name FROM consultations WHERE id = $1`, mine).Scan(&name))
	require.Equal(t, "Dra. López", name)
}

func TestCreate_AnOwnConsultationOfATutorIsNotLinkedByTheOwner(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	tutor := newAccount(t, pool, account.PlanFree)
	join(t, pool, owner, tutor, "tutor")
	// The Tutor's own consultation: no child, the Tutor's account. Private by default, so the owner has no level over it.
	var own uuid.UUID
	require.NoError(t, pool.QueryRow(ctx, `
		INSERT INTO consultations (account_id, child_id, doctor_name, consult_date, photo, notes)
		VALUES ($1, NULL, 'Dr. Privado', current_date, '\x00'::bytea, '') RETURNING id`, tutor.id).Scan(&own))

	_, linked, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Privado"}, []uuid.UUID{own}, nil)
	require.NoError(t, err)
	require.Equal(t, 0, linked.Consultations)
	// The Tutor, who is Full over their own, links it to the family's directory.
	_, linked, err = repo.Create(ctx, owner.id, tutor.id, doctors.Input{Name: "Dr. Privado"}, []uuid.UUID{own}, nil)
	require.NoError(t, err)
	require.Equal(t, 1, linked.Consultations)
}

func TestValidLink_FollowsTheFamilyOfTheRecord(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	tutor := newAccount(t, pool, account.PlanFree)
	memberID := join(t, pool, owner, tutor, "tutor")
	stranger := newAccount(t, pool, account.PlanPaid)

	d, _, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Familia"}, nil, nil)
	require.NoError(t, err)

	valid := func(who person) bool {
		ok, err := doctors.ValidDoctorForAccount(ctx, pool, d.ID, who.id)
		require.NoError(t, err)
		return ok
	}
	require.True(t, valid(owner))
	require.True(t, valid(tutor), "a member uses the owner's directory")
	require.False(t, valid(stranger))
	ok, err := doctors.ValidDoctorForAccount(ctx, pool, uuid.New(), owner.id)
	require.NoError(t, err)
	require.False(t, ok, "a doctor that does not exist")

	// A consultation of the Tutor linked to the family's doctor reads as valid while they are in the family and not after they leave.
	own := consultationOf(t, pool, tutor)
	_, err = pool.Exec(ctx, `UPDATE consultations SET doctor_id = $2 WHERE id = $1`, own, d.ID)
	require.NoError(t, err)
	validRow := func() bool {
		var ok bool
		require.NoError(t, pool.QueryRow(ctx, `SELECT `+doctors.ValidLinkSQL("k")+` FROM consultations k WHERE k.id = $1`, own).Scan(&ok))
		return ok
	}
	require.True(t, validRow())
	_, err = pool.Exec(ctx, `UPDATE family_members SET status = 'left', ended_at = now(), ended_by_account_id = account_id WHERE id = $1`, memberID)
	require.NoError(t, err)
	require.False(t, validRow(), "who left the family no longer shows its doctor")
	require.False(t, valid(tutor))
	var nolink bool
	require.NoError(t, pool.QueryRow(ctx, `SELECT `+doctors.ValidLinkSQL("k")+` FROM consultations k WHERE k.id = $1`, consultationOf(t, pool, owner)).Scan(&nolink))
	require.False(t, nolink, "no doctor_id is no link")

	// An owner with nobody active who joins another family uses that family's directory.
	solo := newAccount(t, pool, account.PlanPaid)
	soloDoctor, _, err := repo.Create(ctx, solo.id, solo.id, doctors.Input{Name: "Dr. Solo"}, nil, nil)
	require.NoError(t, err)
	ok, err = doctors.ValidDoctorForAccount(ctx, pool, soloDoctor.ID, solo.id)
	require.NoError(t, err)
	require.True(t, ok)
	join(t, pool, stranger, solo, "tutor")
	ok, err = doctors.ValidDoctorForAccount(ctx, pool, soloDoctor.ID, solo.id)
	require.NoError(t, err)
	require.False(t, ok)
}

type capture struct {
	mu      sync.Mutex
	entries []errorlog.Entry
}

func (c *capture) Create(_ context.Context, e *errorlog.Entry) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.entries = append(c.entries, *e)
	return nil
}

func router(pool *pgxpool.Pool, rec *capture, level access.Level, actor uuid.UUID) http.Handler {
	h := doctors.NewHandler(doctors.NewService(doctors.NewRepository(pool)), httpx.NewResponder(rec))
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r.WithContext(access.WithAccess(r.Context(), access.Access{Level: level, ActorAccountID: actor})))
		})
	})
	r.Get("/accounts/{accountId}/doctors", h.ListDoctors)
	r.Post("/accounts/{accountId}/doctors", h.CreateDoctor)
	r.Get("/accounts/{accountId}/doctors/unlinked-names", h.UnlinkedNames)
	r.Get("/doctors/{doctorId}", h.GetDoctor)
	r.Put("/doctors/{doctorId}", h.UpdateDoctor)
	r.Delete("/doctors/{doctorId}", h.DeleteDoctor)
	return r
}

func call(t *testing.T, r http.Handler, method, path, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	var out map[string]any
	if rec.Body.Len() > 0 {
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
	}
	return rec.Code, out
}

func TestHandler_TheContract(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanFree)
	rec := &capture{}
	full := router(pool, rec, access.Full, owner.id)
	base := "/accounts/" + owner.id.String() + "/doctors"

	code, created := call(t, full, http.MethodPost, base, `{"name":"Dra. Laura Méndez","specialty":"Pediatra","phones":[{"number":"33 1234 5678","label":"Consultorio"},{"number":"33 8765 4321","label":null}],"place":"Hospital","mapsUrl":"https://maps.app.goo.gl/x"}`)
	require.Equal(t, http.StatusCreated, code)
	require.Equal(t, "Dra. Laura Méndez", created["name"])
	require.Nil(t, created["address"])
	require.Equal(t, map[string]any{"consultations": float64(0), "appointments": float64(0)}, created["linked"])
	phones := created["phones"].([]any)
	require.Len(t, phones, 2)
	require.Equal(t, "Consultorio", phones[0].(map[string]any)["label"])
	require.Nil(t, phones[1].(map[string]any)["label"])
	id := created["id"].(string)

	code, list := call(t, full, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, true, list["canEdit"])
	require.Len(t, list["doctors"], 1)

	code, detail := call(t, full, http.MethodGet, "/doctors/"+id, "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, true, detail["canEdit"])
	require.Equal(t, "Dra. Laura Méndez", detail["doctor"].(map[string]any)["name"])

	code, edited := call(t, full, http.MethodPut, "/doctors/"+id, `{"name":"Dra. L. Méndez","phones":[]}`)
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, "Dra. L. Méndez", edited["name"])
	require.Empty(t, edited["phones"])
	require.NotNil(t, edited["updatedAt"])

	mark := router(pool, rec, access.Mark, owner.id)
	code, list = call(t, mark, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, code)
	require.Equal(t, false, list["canEdit"])

	// A link to open from a record belongs to the family: ids that are not uuids are refused whole.
	code, bad := call(t, full, http.MethodPost, base, `{"name":"x","linkConsultationIds":["nope"]}`)
	require.Equal(t, http.StatusBadRequest, code)
	require.Equal(t, "invalid_request", bad["error"])
	ids := make([]string, 51)
	for i := range ids {
		ids[i] = uuid.NewString()
	}
	body, _ := json.Marshal(map[string]any{"name": "x", "linkAppointmentIds": ids})
	code, _ = call(t, full, http.MethodPost, base, string(body))
	require.Equal(t, http.StatusBadRequest, code)

	// Unknown fields and unreadable bodies are invalid_request.
	code, bad = call(t, full, http.MethodPost, base, `{"name":"x","favorite":true}`)
	require.Equal(t, http.StatusBadRequest, code)
	require.Equal(t, "invalid_request", bad["error"])
	code, _ = call(t, full, http.MethodPut, "/doctors/"+id, `{`)
	require.Equal(t, http.StatusBadRequest, code)
	// Anything after the JSON value is refused whole (a second value would otherwise be ignored and a PUT would clear the rest); spaces are fine.
	for _, trailing := range []string{` {"name":"Dr. B"}`, ` x`, `]`} {
		code, bad = call(t, full, http.MethodPut, "/doctors/"+id, `{"name":"Dr. A"}`+trailing)
		require.Equal(t, http.StatusBadRequest, code, trailing)
		require.Equal(t, "invalid_request", bad["error"])
		code, _ = call(t, full, http.MethodPost, base, `{"name":"Dr. A"}`+trailing)
		require.Equal(t, http.StatusBadRequest, code, trailing)
	}
	code, _ = call(t, full, http.MethodPut, "/doctors/"+id, `{"name":"Dr. A"}`+"  \n\t ")
	require.Equal(t, http.StatusOK, code)

	// Field errors name the field and carry a fixed code.
	code, verr := call(t, full, http.MethodPost, base, `{"name":"","phones":[{"number":"12"}]}`)
	require.Equal(t, http.StatusBadRequest, code)
	require.Equal(t, "validation_error", verr["error"])
	fields := map[string]string{}
	for _, d := range verr["details"].([]any) {
		m := d.(map[string]any)
		fields[m["field"].(string)] = m["message"].(string)
	}
	require.Equal(t, map[string]string{"name": "required", "phones[0].number": "invalid"}, fields)

	code, gone := call(t, full, http.MethodDelete, "/doctors/"+id, "")
	require.Equal(t, http.StatusNoContent, code)
	require.Nil(t, gone)
	for _, c := range []struct{ method, path, body string }{
		{http.MethodGet, "/doctors/" + id, ""}, {http.MethodPut, "/doctors/" + id, `{"name":"x"}`}, {http.MethodDelete, "/doctors/" + id, ""},
	} {
		code, nf := call(t, full, c.method, c.path, c.body)
		require.Equal(t, http.StatusNotFound, code, c.method)
		require.Equal(t, "doctor_not_found", nf["error"])
	}
	for _, p := range []string{"/doctors/not-a-uuid", "/accounts/not-a-uuid/doctors"} {
		code, _ := call(t, full, http.MethodGet, p, "")
		require.Equal(t, http.StatusNotFound, code, p)
	}
	code, _ = call(t, full, http.MethodPut, "/doctors/not-a-uuid", `{}`)
	require.Equal(t, http.StatusNotFound, code)
	code, _ = call(t, full, http.MethodDelete, "/doctors/not-a-uuid", "")
	require.Equal(t, http.StatusNotFound, code)
	code, _ = call(t, full, http.MethodPost, "/accounts/not-a-uuid/doctors", `{}`)
	require.Equal(t, http.StatusNotFound, code)
}

func TestHandler_TheLimitIs422(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanFree)
	_, err := pool.Exec(context.Background(), `INSERT INTO family_doctors (account_id, name) SELECT $1, 'D' || g FROM generate_series(1, $2::int) g`, owner.id, doctors.MaxDoctors)
	require.NoError(t, err)
	r := router(pool, &capture{}, access.Full, owner.id)
	code, refused := call(t, r, http.MethodPost, "/accounts/"+owner.id.String()+"/doctors", `{"name":"uno más"}`)
	require.Equal(t, http.StatusUnprocessableEntity, code)
	require.Equal(t, "doctor_limit_exceeded", refused["error"])
	require.Equal(t, "200", refused["limit"])
}

// What the family wrote about a doctor never reaches error_logs: not in a validation error, not in a refusal, not in a 500.
func TestErrorLogsNeverCarryTheDoctor(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanFree)
	rec := &capture{}
	r := router(pool, rec, access.Full, owner.id)
	base := "/accounts/" + owner.id.String() + "/doctors"
	secrets := []string{"Secreto", "5512345678", "Calle Privada 12", "nota reservada"}

	// A validation error (the name is fine, the phone is not).
	call(t, r, http.MethodPost, base, `{"name":"Dr. Secreto","specialty":"`+strings.Repeat("x", 90)+`","phones":[{"number":"5512345678abc"}],"address":"Calle Privada 12","note":"nota reservada","mapsUrl":"http://Secreto"}`)
	// An unknown field with the data in it.
	call(t, r, http.MethodPost, base, `{"name":"Dr. Secreto","note":"nota reservada","extra":1}`)
	// A refusal of the cap.
	_, err := pool.Exec(context.Background(), `INSERT INTO family_doctors (account_id, name) SELECT $1, 'D' || g FROM generate_series(1, $2::int) g`, owner.id, doctors.MaxDoctors)
	require.NoError(t, err)
	call(t, r, http.MethodPost, base, `{"name":"Dr. Secreto","address":"Calle Privada 12","note":"nota reservada","phones":[{"number":"5512345678"}]}`)
	// A missing doctor.
	call(t, r, http.MethodPut, "/doctors/"+uuid.NewString(), `{"name":"Dr. Secreto","phones":[{"number":"5512345678"}],"note":"nota reservada"}`)
	// The database down: a 500 must not carry the body either.
	closed, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	closed.Close()
	call(t, router(closed, rec, access.Full, owner.id), http.MethodPost, base, `{"name":"Dr. Secreto","phones":[{"number":"5512345678"}],"note":"nota reservada","address":"Calle Privada 12"}`)

	time.Sleep(100 * time.Millisecond)
	rec.mu.Lock()
	defer rec.mu.Unlock()
	require.GreaterOrEqual(t, len(rec.entries), 5)
	for _, e := range rec.entries {
		for _, s := range secrets {
			require.NotContains(t, e.Message, s)
			require.NotContains(t, e.Endpoint, s)
		}
	}
}

func TestHandler_DatabaseUnavailable(t *testing.T) {
	pool := testPool(t)
	closed, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	closed.Close()
	owner := newAccount(t, pool, account.PlanFree)
	r := router(closed, &capture{}, access.Full, owner.id)
	base := "/accounts/" + owner.id.String() + "/doctors"
	id := uuid.NewString()
	for _, c := range []struct{ method, path, body string }{
		{http.MethodGet, base, ""}, {http.MethodPost, base, `{"name":"x"}`}, {http.MethodGet, "/doctors/" + id, ""},
		{http.MethodPut, "/doctors/" + id, `{"name":"x"}`}, {http.MethodDelete, "/doctors/" + id, ""},
	} {
		code, out := call(t, r, c.method, c.path, c.body)
		require.Equal(t, http.StatusInternalServerError, code, c.method+" "+c.path)
		require.Equal(t, "internal_error", out["error"])
	}
	_, err = doctors.NewRepository(closed).OwnerOf(context.Background(), uuid.New())
	require.Error(t, err)
	_, err = doctors.NewRepository(pool).OwnerOf(context.Background(), uuid.New())
	require.ErrorIs(t, err, doctors.ErrDoctorNotFound)
	ownerOf, err := doctors.NewRepository(pool).OwnerOf(context.Background(), mustDoctor(t, pool, owner))
	require.NoError(t, err)
	require.Equal(t, owner.id, ownerOf)
	valid, err := doctors.ValidDoctorForAccount(context.Background(), closed, uuid.New(), owner.id)
	require.Error(t, err)
	require.False(t, valid, "a failed check never says the doctor is valid")
}

func mustDoctor(t *testing.T, pool *pgxpool.Pool, owner person) uuid.UUID {
	t.Helper()
	d, _, err := doctors.NewRepository(pool).Create(context.Background(), owner.id, owner.id, doctors.Input{Name: "Dr. X"}, nil, nil)
	require.NoError(t, err)
	return d.ID
}

func TestCreate_DoesNotOverwriteADoctorChosenWhileTheImportWaits(t *testing.T) {
	pool := testPool(t)
	repo := doctors.NewRepository(pool)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	mine := consultationOf(t, pool, owner)
	chosen := mustDoctor(t, pool, owner)

	// Another edit holds the consultation's row with a valid doctor while the import (which read it as «no doctor») waits for it.
	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `UPDATE consultations SET doctor_id = $2 WHERE id = $1`, mine, chosen)
	require.NoError(t, err)

	type result struct {
		linked doctors.Linked
		err    error
	}
	done := make(chan result, 1)
	go func() {
		_, linked, err := repo.Create(ctx, owner.id, owner.id, doctors.Input{Name: "Dr. Importado"}, []uuid.UUID{mine}, nil)
		done <- result{linked, err}
	}()
	time.Sleep(500 * time.Millisecond)
	require.NoError(t, tx.Commit(ctx))
	res := <-done
	require.NoError(t, res.err)
	require.Equal(t, 0, res.linked.Consultations, "the doctor chosen meanwhile is not replaced")
	require.Equal(t, &chosen, doctorIDOf(t, pool, "consultations", mine))
}

func TestValidDoctorForAccount_HoldsTheDoctorSoARemovalWaits(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	d := mustDoctor(t, pool, owner)
	ctx := context.Background()

	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	ok, err := doctors.ValidDoctorForAccount(ctx, tx, d, owner.id)
	require.NoError(t, err)
	require.True(t, ok)

	// A removal now waits for the write that checked the doctor (so the foreign key cannot fail that write).
	waiting, cancel := context.WithTimeout(ctx, 700*time.Millisecond)
	defer cancel()
	_, err = pool.Exec(waiting, `DELETE FROM family_doctors WHERE id = $1`, d)
	require.Error(t, err, "the removal must wait for the transaction that validated the doctor")

	var still bool
	require.NoError(t, pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM family_doctors WHERE id = $1)`, d).Scan(&still))
	require.True(t, still, "the doctor is still there while the write that checked it is open")
	require.NoError(t, tx.Commit(ctx))
}
