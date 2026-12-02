package main

import (
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"
)

func TestRun_ConnectionFailureNamesTheCause(t *testing.T) {
	const user, pass, port = "someuser7", "sup3rsecret", "59871"
	cases := map[string]struct{ dsn, cause string }{
		"malformed": {"postgres://" + user + ":" + pass + "@[bad/somedb", "la DATABASE_URL no tiene el formato"},
		"refused":   {"postgres://" + user + ":" + pass + "@127.0.0.1:" + port + "/somedb?sslmode=disable", "el servidor de la base no respondió"},
		"dns":       {"postgres://" + user + ":" + pass + "@nombre-que-no-existe.invalid:" + port + "/somedb?sslmode=disable", "no se encontró el servidor de la base"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			code, stdout, stderr := runWith(t, fstest.MapFS{}, map[string]string{"DATABASE_URL": c.dsn}, "status")
			require.Equal(t, 2, code)
			require.Contains(t, stderr, "no se pudo conectar a la base: "+c.cause)
			for _, leak := range []string{user, pass, port, "127.0.0.1", "nombre-que-no-existe", "somedb"} {
				require.NotContains(t, stdout+stderr, leak)
			}
		})
	}
}
