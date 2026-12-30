package cabinet_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/internal/access"
	"github.com/Ulisesgtz/medic-track/backend/internal/account"
	"github.com/Ulisesgtz/medic-track/backend/internal/cabinet"
)

// specs/062, the owner's change of 2026-12-30: only the name is required. Quantity, unit and expiry date are optional.

func TestValidate_OnlyTheNameIsRequired(t *testing.T) {
	in, errs := cabinet.Validate(cabinet.Input{Name: "Zinc"})
	require.Empty(t, errs)
	require.Nil(t, in.Quantity)
	require.Nil(t, in.Unit)
	require.Nil(t, in.Expires)

	// Quantity and unit are independent, and 0 is a quantity.
	in, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Quantity: intp(0)})
	require.Empty(t, errs)
	require.Equal(t, 0, *in.Quantity)
	in, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Unit: strp("ml")})
	require.Empty(t, errs)
	require.Equal(t, "ml", *in.Unit)

	// An empty unit and a date with nothing written are empty.
	in, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Unit: strp(""), Expires: &cabinet.Expires{}})
	require.Empty(t, errs)
	require.Nil(t, in.Unit)
	require.Nil(t, in.Expires)

	// What is written is still checked.
	_, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Quantity: intp(-1)})
	require.Equal(t, "quantity", errs[0].Field)
	for _, half := range []cabinet.Expires{{Year: 2027}, {Month: 3}, {Day: intp(3)}, {Year: 2027, Day: intp(3)}} {
		_, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Expires: &half})
		require.Len(t, errs, 1, half)
		require.Equal(t, "expires", errs[0].Field)
		require.Equal(t, "Elige el mes y el año, o deja la fecha vacía.", errs[0].Message)
	}
	_, errs = cabinet.Validate(cabinet.Input{Name: "Zinc", Expires: &cabinet.Expires{Year: 2027, Month: 2, Day: intp(30)}})
	require.Equal(t, "Elige el mes y el año de la caducidad.", errs[0].Message)
}

func TestHandler_OnlyTheNameAndEmptyingData(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	r := router(pool, &capture{}, access.Full, owner)
	base := "/accounts/" + owner.String() + "/medicine-cabinet"

	empty := func(item map[string]any) {
		t.Helper()
		for _, field := range []string{"quantity", "unit", "expires"} {
			require.Contains(t, item, field)
			require.Nil(t, item[field], field)
		}
	}

	code, item := call(t, r, http.MethodPost, base, `{"name":"Zinc"}`)
	require.Equal(t, http.StatusCreated, code, item)
	empty(item)
	id := item["id"].(string)

	code, item = call(t, r, http.MethodPost, base, `{"name":"Suero","quantity":null,"unit":"","expires":null}`)
	require.Equal(t, http.StatusCreated, code, item)
	empty(item)

	// Each datum on its own, then emptied again by editing.
	code, item = call(t, r, http.MethodPut, base+"/"+id, `{"name":"Zinc","quantity":0}`)
	require.Equal(t, http.StatusOK, code, item)
	require.Equal(t, float64(0), item["quantity"])
	require.Nil(t, item["unit"])
	code, item = call(t, r, http.MethodPut, base+"/"+id, `{"name":"Zinc","unit":"tablet","expires":{"year":2027,"month":3}}`)
	require.Equal(t, http.StatusOK, code, item)
	require.Nil(t, item["quantity"])
	require.Equal(t, "tablet", item["unit"])
	require.Equal(t, map[string]any{"year": float64(2027), "month": float64(3), "day": nil}, item["expires"])
	code, item = call(t, r, http.MethodPut, base+"/"+id, `{"name":"Zinc"}`)
	require.Equal(t, http.StatusOK, code, item)
	empty(item)

	code, list := call(t, r, http.MethodGet, base, "")
	require.Equal(t, http.StatusOK, code)
	require.Len(t, list["items"], 2)
	for _, it := range list["items"].([]any) {
		empty(it.(map[string]any))
	}
}

func TestDatabase_ExpiryMonthAndYearGoTogether(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	owner := newAccount(t, pool, account.PlanPaid)
	insert := `INSERT INTO medicine_cabinet_items (account_id, name, expires_year, expires_month, expires_day, created_by_account_id)
		VALUES ($1, 'Zinc', $2, $3, $4, $1)`
	_, err := pool.Exec(ctx, insert, owner, nil, nil, nil)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, insert, owner, 2027, 3, nil)
	require.NoError(t, err)
	for _, bad := range [][]any{{2027, nil, nil}, {nil, 3, nil}, {nil, nil, 12}} {
		_, err = pool.Exec(ctx, insert, append([]any{owner}, bad...)...)
		require.ErrorContains(t, err, "medicine_cabinet_items_expiry_together", bad)
	}
}

// The owner's change of 2026-12-30: «sobres» and «ampolletas» are units too.
func TestHandler_SachetsAndAmpoules(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	r := router(pool, &capture{}, access.Full, owner)
	base := "/accounts/" + owner.String() + "/medicine-cabinet"

	for _, unit := range []string{"sachet", "ampoule"} {
		code, item := call(t, r, http.MethodPost, base, `{"name":"Zinc","quantity":3,"unit":"`+unit+`"}`)
		require.Equal(t, http.StatusCreated, code, item)
		code, item = call(t, r, http.MethodGet, base+"/"+item["id"].(string), "")
		require.Equal(t, http.StatusOK, code)
		require.Equal(t, unit, item["unit"])
	}
}

func TestDatabase_RefusesAnUnknownUnit(t *testing.T) {
	pool := testPool(t)
	owner := newAccount(t, pool, account.PlanPaid)
	_, err := pool.Exec(context.Background(),
		`INSERT INTO medicine_cabinet_items (account_id, name, unit, created_by_account_id) VALUES ($1, 'Zinc', 'jar', $1)`, owner)
	require.ErrorContains(t, err, "medicine_cabinet_items_unit")
}
