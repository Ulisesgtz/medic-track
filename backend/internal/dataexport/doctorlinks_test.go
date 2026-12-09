package dataexport

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// specs/105: the doctor's links go in the download as the family made them (what was shared, for how long, who made and who cut
// it), never the token's hash — the one thing that would let a stranger tell links apart — and never another account's.
func TestExport_DoctorLinksWithoutTheTokenHash(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	f := seedFamily(t, pool)
	hash := strings.Repeat("\xab", 32)
	_, err := pool.Exec(ctx, `
		INSERT INTO doctor_links (child_id, account_id, token_hash, sections, note, expires_at, created_by, created_at, last_opened_at, revoked_at, revoked_by)
		VALUES ($1, $2, $3, ARRAY['record','growth'], 'Dra. Pérez', now() + interval '7 days', $4, now() - interval '1 hour', now() - interval '10 minutes', NULL, NULL),
		       ($1, $2, $5, ARRAY['consultations'], NULL, now() + interval '1 day', $2, now() - interval '2 hours', NULL, now() - interval '1 hour', $4),
		       ($6, $7, $8, ARRAY['record'], 'ajena', now() + interval '1 day', $7, now(), NULL, NULL, NULL)`,
		f.Child, f.Owner, []byte(hash), f.Tutor, []byte(strings.Repeat("\xcd", 32)), f.OtherChild, f.Other, []byte(strings.Repeat("\xef", 32)))
	require.NoError(t, err)

	e, err := Collect(ctx, pool, Own(f.Owner), exportNow)
	require.NoError(t, err)
	links := table(t, e, "ligas_del_medico")
	require.Len(t, links.Rows, 2, "the two of the child, never the other account's")
	require.Equal(t, []string{"id", "hijo_id", "secciones", "nota", "creada_por", "creada_el", "vence_el", "ultima_apertura", "cortada_por", "cortada_el"}, links.Columns)
	// Oldest first, like every table: the one that was cut, then the one in force.
	require.Equal(t, "Consultas", *column(t, links, 0, "secciones"))
	require.Equal(t, "Beto", *column(t, links, 0, "cortada_por"))
	require.NotNil(t, column(t, links, 0, "cortada_el"))
	require.Equal(t, "Ficha, Crecimiento", *column(t, links, 1, "secciones"))
	require.Equal(t, "Dra. Pérez", *column(t, links, 1, "nota"))
	require.NotNil(t, column(t, links, 1, "ultima_apertura"))
	require.Nil(t, column(t, links, 1, "cortada_el"))

	raw, err := json.Marshal(e.Tables)
	require.NoError(t, err)
	for _, b := range []string{"\xab", "\xcd", "\xef"} {
		require.NotContains(t, string(raw), b)
	}
	for _, tb := range e.Tables {
		require.NotContains(t, strings.Join(tb.Columns, ","), "token", "no table has a column about the token: "+tb.Name)
	}

	kids, err := Collect(ctx, pool, FamilyChildren(f.Owner), exportNow)
	require.NoError(t, err)
	require.Len(t, table(t, kids, "ligas_del_medico").Rows, 2, "a link is a child's: the children-only export has them too")
}
