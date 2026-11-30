package server

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAuthorizedPartiesWarning(t *testing.T) {
	cases := []struct {
		name, origin, parties string
		warns                 bool
	}{
		{"deployed and empty", "https://dev.pedi-track.com", "", true},
		{"deployed and blank", "https://dev.pedi-track.com", "  ", true},
		{"deployed and set", "https://dev.pedi-track.com", "https://dev.pedi-track.com", false},
		{"no origin (a developer's machine)", "", "", false},
		{"localhost", "http://localhost:5173", "", false},
		{"loopback", "http://127.0.0.1:5173", "", false},
		{"unparseable origin is treated as deployed", "http://%zz", "", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := AuthorizedPartiesWarning(c.origin, c.parties)
			if c.warns {
				require.Contains(t, got, "CLERK_AUTHORIZED_PARTIES")
			} else {
				require.Empty(t, got)
			}
		})
	}
}
