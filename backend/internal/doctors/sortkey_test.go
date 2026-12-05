package doctors_test

import (
	"testing"

	"github.com/google/uuid"

	"github.com/Ulisesgtz/medic-track/backend/internal/doctors"
)

// The same table lives in frontend/src/features/doctors/sortKey.test.ts: the server and the phone must order alike.
var sortKeyCases = []struct{ name, want string }{
	{"Dra. Laura Méndez", "laura mendez"},
	{"Dr. Pérez", "perez"},
	{"dr Pérez", "perez"},
	{"DRA Ñandú", "nandu"},
	{"Drake Ramírez", "drake ramirez"},
	{"Doctor Lima", "doctor lima"},
	{"  Dr.   Ávila ", "avila"},
	{"Dr.", "dr."},
	{"Ángeles", "angeles"},
	{"Álvarez", "alvarez"}, // the accent written as a combining mark, which Validate accepts
	{"Dra. Muñoz", "munoz"},
}

func TestSortKey(t *testing.T) {
	for _, c := range sortKeyCases {
		if got := doctors.SortKey(c.name); got != c.want {
			t.Errorf("SortKey(%q) = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestSort_IgnoresTitleAndTieBreaksByNameAndID(t *testing.T) {
	low, high := uuid.MustParse("00000000-0000-0000-0000-000000000001"), uuid.MustParse("00000000-0000-0000-0000-000000000002")
	list := []doctors.Doctor{
		{ID: high, Name: "Dr. Pérez"},
		{ID: low, Name: "Dr. Pérez"},
		{ID: uuid.New(), Name: "Dra. Álvarez"},
		{ID: uuid.New(), Name: "Dr Perez"},
		{ID: uuid.New(), Name: "Zamora"},
		{ID: uuid.New(), Name: "Béjar"},
	}
	doctors.Sort(list)
	var got []string
	for _, d := range list {
		got = append(got, d.Name)
	}
	want := []string{"Dra. Álvarez", "Béjar", "Dr Perez", "Dr. Pérez", "Dr. Pérez", "Zamora"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order = %v, want %v", got, want)
		}
	}
	if list[3].ID != low || list[4].ID != high {
		t.Errorf("same name must tie-break by id")
	}
}
