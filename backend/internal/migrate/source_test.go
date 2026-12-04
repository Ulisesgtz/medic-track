package migrate

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/require"

	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

func files(m map[string]string) fstest.MapFS {
	out := fstest.MapFS{}
	for name, body := range m {
		out[name] = &fstest.MapFile{Data: []byte(body)}
	}
	return out
}

func TestLoad_ParsesNumberAndNameInAscendingOrder(t *testing.T) {
	got, err := Load(files(map[string]string{
		"0010_late.sql":   "SELECT 10;",
		"0002_second.sql": "SELECT 2;",
		"0001_first.sql":  "SELECT 1;",
	}))
	require.NoError(t, err)
	require.Len(t, got, 3)
	require.Equal(t, []int{1, 2, 10}, []int{got[0].Version, got[1].Version, got[2].Version})
	require.Equal(t, "first", got[0].Name)
	require.Equal(t, "SELECT 10;", got[2].SQL)
}

func TestLoad_IgnoresNonSQLFiles(t *testing.T) {
	got, err := Load(files(map[string]string{"0001_a.sql": "x", "migrations.go": "package x", "README.md": "hi"}))
	require.NoError(t, err)
	require.Len(t, got, 1)
}

func TestLoad_RejectsInvalidNames(t *testing.T) {
	for _, name := range []string{"1_a.sql", "00001_a.sql", "0001a.sql", "0001_.sql", "abcd_a.sql", "0001_A b.sql", "0000_zero.sql"} {
		_, err := Load(files(map[string]string{name: "x"}))
		require.Error(t, err, name)
	}
}

func TestLoad_RejectsRepeatedNumber(t *testing.T) {
	_, err := Load(files(map[string]string{"0001_a.sql": "x", "0001_b.sql": "y"}))
	require.ErrorContains(t, err, "0001")
}

func TestLoad_ChecksumIgnoresLineEndings(t *testing.T) {
	lf, err := Load(files(map[string]string{"0001_a.sql": "SELECT 1;\nSELECT 2;\n"}))
	require.NoError(t, err)
	crlf, err := Load(files(map[string]string{"0001_a.sql": "SELECT 1;\r\nSELECT 2;\r\n"}))
	require.NoError(t, err)
	require.Equal(t, lf[0].Checksum, crlf[0].Checksum)
	sum := sha256.Sum256([]byte("SELECT 1;\nSELECT 2;\n"))
	require.Equal(t, hex.EncodeToString(sum[:]), lf[0].Checksum)
	other, _ := Load(files(map[string]string{"0001_a.sql": "SELECT 3;\n"}))
	require.NotEqual(t, lf[0].Checksum, other[0].Checksum)
}

func TestLoad_ManualOnlyWithExactFirstLine(t *testing.T) {
	cases := map[string]bool{
		"-- peditrack:manual\nDROP TABLE x;":   true,
		"-- peditrack:manual\r\nDROP TABLE x;": true,
		"-- peditrack:manual extra\nSELECT 1;": false,
		"-- Peditrack:manual\nSELECT 1;":       false,
		"SELECT 1;\n-- peditrack:manual\n":     false,
		"":                                     false,
	}
	for body, want := range cases {
		got, err := Load(files(map[string]string{"0001_a.sql": body}))
		require.NoError(t, err)
		require.Equal(t, want, got[0].Manual, body)
	}
}

func TestExecutableSQL_DropsTransactionControlLinesOnly(t *testing.T) {
	in := "-- c\n  BEGIN;  \nSELECT 'BEGIN;';\nCOMMIT;\nSELECT 2;\n"
	got := executableSQL(in)
	require.NotContains(t, got, "\n  BEGIN;")
	require.Contains(t, got, "SELECT 'BEGIN;';")
	require.Contains(t, got, "SELECT 2;")
	require.NotContains(t, got, "COMMIT;\n")
}

func TestLoad_ExecutableSQLIsCleanButChecksumIsOfTheOriginal(t *testing.T) {
	body := "BEGIN;\nSELECT 1;\nCOMMIT;\n"
	got, err := Load(files(map[string]string{"0001_a.sql": body}))
	require.NoError(t, err)
	require.Equal(t, body, got[0].SQL)
	sum := sha256.Sum256([]byte(body))
	require.Equal(t, hex.EncodeToString(sum[:]), got[0].Checksum)
	require.NotContains(t, executableSQL(got[0].SQL), "BEGIN;")
}

func TestLoad_RealMigrationsAreNumberedWithoutGaps(t *testing.T) {
	got, err := Load(migrations.FS)
	require.NoError(t, err)
	require.NotEmpty(t, got)
	for i, m := range got {
		require.Equal(t, i+1, m.Version)
	}
}

func TestExecutableSQL_KeepsCRLFOfTheKeptLines(t *testing.T) {
	require.Equal(t, "SELECT 1;\r\n", executableSQL("BEGIN;\r\nSELECT 1;\r\nCOMMIT;\r\n")[:0]+executableSQL("BEGIN;\r\nSELECT 1;\r\n"))
}
