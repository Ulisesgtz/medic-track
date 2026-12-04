package family

import (
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// specs/096, T017: a unique violation on "one active family per person" is the answer "already in a family", never a 500.
func TestMapAcceptInsertError(t *testing.T) {
	boom := errors.New("connection reset")
	cases := []struct {
		name string
		err  error
		is   error
	}{
		{"the one-family index", &pgconn.PgError{Code: "23505", ConstraintName: "uq_family_members_active_person"}, ErrAlreadyInFamily},
		{"the same index, wrapped", errors.Join(boom, &pgconn.PgError{Code: "23505", ConstraintName: "uq_family_members_active_person"}), ErrAlreadyInFamily},
		{"another unique index is not that answer", &pgconn.PgError{Code: "23505", ConstraintName: "some_other_index"}, nil},
		{"another code on that index is not that answer", &pgconn.PgError{Code: "23503", ConstraintName: "uq_family_members_active_person"}, nil},
		{"a plain error", boom, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := mapAcceptInsertError(c.err)
			if c.is != nil {
				require.ErrorIs(t, got, c.is)
				return
			}
			require.NotErrorIs(t, got, ErrAlreadyInFamily)
			require.ErrorContains(t, got, "adding the member")
		})
	}
}
