package dataexport

import (
	"bytes"
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

// seedAcceptances gives the owner two acceptances (inserted out of order) and the other account one.
func seedAcceptances(t *testing.T, pool *pgxpool.Pool, f family) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `INSERT INTO legal_acceptances (account_id, terms_version, privacy_version, consent_version, accepted_at) VALUES
		($1, '2027-06-10', '2027-06-11', '2027-06-12', '2027-06-20 18:00:00+00'),
		($1, '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-03 01:04:05+00'),
		($2, '1999-01-01', '1999-01-01', '1999-01-01', '1999-01-01 00:00:00+00')`, f.Owner, f.Other)
	require.NoError(t, err)
	// Registered after seedFamily's, so it runs first: the rows point at the accounts.
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM legal_acceptances WHERE account_id = ANY($1)`, []uuid.UUID{f.Owner, f.Other})
	})
}

// leeme is LEEME.txt of the ZIP of that scope.
func leeme(t *testing.T, pool *pgxpool.Pool, scope Scope) string {
	t.Helper()
	e, err := Collect(context.Background(), pool, scope, exportNow)
	require.NoError(t, err)
	var out bytes.Buffer
	require.NoError(t, Write(context.Background(), &out, e, func(context.Context, Photo) ([]byte, error) { return jpegBytes, nil }))
	return string(unzip(t, out.Bytes())["LEEME.txt"])
}

const wantAcceptancesNote = "- aceptaciones.csv: qué versión de los Términos, del Aviso de privacidad y de las casillas aceptaste, y cuándo."

func TestCollect_OwnExportHasTheAcceptancesOfTheAccountOldestFirst(t *testing.T) {
	pool := testPool(t)
	f := seedFamily(t, pool)
	seedAcceptances(t, pool, f)

	e, err := Collect(context.Background(), pool, Own(f.Owner), exportNow)
	require.NoError(t, err)

	got := table(t, e, "aceptaciones")
	require.Equal(t, []string{"terminos_version", "aviso_version", "casillas_version", "aceptado_el"}, got.Columns)
	require.Len(t, got.Rows, 2, "nothing of the other account")
	for i, want := range [][]string{
		{"2027-02-01", "2027-02-02", "2027-02-03"},
		{"2027-06-10", "2027-06-11", "2027-06-12"},
	} {
		require.Equal(t, want[0], *column(t, got, i, "terminos_version"))
		require.Equal(t, want[1], *column(t, got, i, "aviso_version"))
		require.Equal(t, want[2], *column(t, got, i, "casillas_version"))
	}
	require.Equal(t, "2027-02-02 19:04:05-06", *column(t, got, 0, "aceptado_el"), "hours as in the other tables: Mexico City")
	require.Contains(t, leeme(t, pool, Own(f.Owner)), wantAcceptancesNote)
}

func TestCollect_WithoutAcceptancesTheTableIsEmpty(t *testing.T) {
	pool := testPool(t)
	f := seedFamily(t, pool)

	e, err := Collect(context.Background(), pool, Own(f.Owner), exportNow)
	require.NoError(t, err)
	require.Empty(t, table(t, e, "aceptaciones").Rows)
}

func TestCollect_FamilyChildrenHasNoAcceptances(t *testing.T) {
	pool := testPool(t)
	f := seedFamily(t, pool)
	seedAcceptances(t, pool, f)

	e, err := Collect(context.Background(), pool, FamilyChildren(f.Owner), exportNow)
	require.NoError(t, err)
	for _, tb := range e.Tables {
		require.NotEqual(t, "aceptaciones", tb.Name, "what the owner accepted is not the children's")
	}
	require.NotContains(t, leeme(t, pool, FamilyChildren(f.Owner)), "aceptaciones")
}
