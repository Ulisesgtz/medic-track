package migrate

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// ciRepo is a throwaway git repository whose «main» branch holds the migrations of the base; changes are made on a
// branch and checked with scripts/check-migrations.sh the way the CI's «Migraciones» job does (contracts/ci-check.md).
type ciRepo struct {
	t    *testing.T
	dir  string
	bash string
}

func newCIRepo(t *testing.T, base map[string]string) *ciRepo {
	t.Helper()
	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("bash is not installed")
	}
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git is not installed")
	}
	r := &ciRepo{t: t, dir: t.TempDir(), bash: bash}
	r.git("init", "-q", "-b", "main")
	r.git("config", "user.email", "ci@example.com")
	r.git("config", "user.name", "ci")
	r.git("config", "core.autocrlf", "false")
	r.git("config", "commit.gpgsign", "false")
	for name, body := range base {
		r.write(name, body)
	}
	r.write("backend/migrations/migrations.go", "package migrations\n")
	r.commit("base")
	r.git("checkout", "-q", "-b", "feature")
	return r
}

func (r *ciRepo) git(args ...string) string {
	r.t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = r.dir
	out, err := cmd.CombinedOutput()
	require.NoError(r.t, err, string(out))
	return string(out)
}

func (r *ciRepo) write(path, body string) {
	r.t.Helper()
	full := filepath.Join(r.dir, filepath.FromSlash(path))
	require.NoError(r.t, os.MkdirAll(filepath.Dir(full), 0o755))
	require.NoError(r.t, os.WriteFile(full, []byte(body), 0o644))
}

func (r *ciRepo) commit(msg string) {
	r.t.Helper()
	r.git("add", "-A")
	r.git("commit", "-q", "--allow-empty", "-m", msg)
}

// check runs the script against main. summary == "" runs it outside GitHub (no GITHUB_STEP_SUMMARY).
func (r *ciRepo) check(summary string) (string, int) {
	r.t.Helper()
	_, thisFile, _, _ := runtime.Caller(0)
	script := filepath.Join(filepath.Dir(thisFile), "..", "..", "..", "scripts", "check-migrations.sh")
	cmd := exec.Command(r.bash, filepath.ToSlash(script), "main")
	cmd.Dir = r.dir
	cmd.Env = append(os.Environ(), "GITHUB_STEP_SUMMARY="+summary)
	out, err := cmd.CombinedOutput()
	if err == nil {
		return string(out), 0
	}
	exit, ok := err.(*exec.ExitError)
	require.True(r.t, ok, err)
	return string(out), exit.ExitCode()
}

var ciBase = map[string]string{
	"backend/migrations/0042_a.sql": "CREATE TABLE a (id int);\n",
	"backend/migrations/0043_b.sql": "CREATE TABLE b (id int);\n",
}

const migDir = "backend/migrations/"

func TestCheckMigrations_NoChangesIsSilent(t *testing.T) {
	r := newCIRepo(t, ciBase)
	r.write("README.md", "x")
	r.write(migDir+"migrations.go", "package migrations\n// changed\n")
	r.commit("not a migration")
	out, code := r.check("")
	require.Equal(t, 0, code, out)
	require.Empty(t, strings.TrimSpace(out))
}

func TestCheckMigrations_ValidNewOne(t *testing.T) {
	r := newCIRepo(t, ciBase)
	r.write(migDir+"0044_x.sql", "ALTER TABLE a ADD COLUMN c int;\n")
	r.commit("new")

	summary := filepath.Join(t.TempDir(), "summary.md")
	out, code := r.check(summary)
	require.Equal(t, 0, code, out)
	want := "Este PR trae la migración 0044_x; se aplica sola al desplegarse."
	require.Contains(t, out, "::notice file=backend/migrations/0044_x.sql::"+want)
	body, err := os.ReadFile(summary)
	require.NoError(t, err)
	require.Contains(t, string(body), want)

	plain, code := r.check("")
	require.Equal(t, 0, code, plain)
	require.Contains(t, plain, want)
	require.NotContains(t, plain, "::notice")
}

func TestCheckMigrations_ManualOne(t *testing.T) {
	r := newCIRepo(t, ciBase)
	r.write(migDir+"0044_drop.sql", "-- peditrack:manual\nALTER TABLE a DROP COLUMN id;\n")
	r.commit("manual")
	out, code := r.check("")
	require.Equal(t, 0, code, out)
	require.Contains(t, out, "Este PR trae la migración 0044_drop; se aplica sola al desplegarse. Es MANUAL: el dueño la aplica con go run ./cmd/migrate apply --include-manual.")
}

func TestCheckMigrations_PublishedOnesAreNotTouched(t *testing.T) {
	cases := map[string]func(r *ciRepo){
		"edited":  func(r *ciRepo) { r.write(migDir+"0043_b.sql", "CREATE TABLE b (id bigint);\n") },
		"deleted": func(r *ciRepo) { r.git("rm", "-q", migDir+"0043_b.sql") },
		"renamed": func(r *ciRepo) { r.git("mv", migDir+"0043_b.sql", migDir+"0043_c.sql") },
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			r := newCIRepo(t, ciBase)
			change(r)
			r.commit(name)
			out, code := r.check("")
			require.Equal(t, 1, code, out)
			require.Contains(t, out, "La migración 0043_b ya está publicada: no se edita ni se borra; agrega una nueva.")
		})
	}
}

func TestCheckMigrations_InvalidName(t *testing.T) {
	for _, name := range []string{"0044_Mayusculas.sql", "44_corto.sql", "0044-guion.sql", "0044_.sql", "0044.sql"} {
		t.Run(name, func(t *testing.T) {
			r := newCIRepo(t, ciBase)
			r.write(migDir+name, "SELECT 1;\n")
			r.commit("bad name")
			out, code := r.check("")
			require.Equal(t, 1, code, out)
			require.Contains(t, out, "Nombre inválido: "+name)
		})
	}
}

func TestCheckMigrations_NumberOrder(t *testing.T) {
	t.Run("repeated", func(t *testing.T) {
		r := newCIRepo(t, ciBase)
		r.write(migDir+"0044_a.sql", "SELECT 1;\n")
		r.write(migDir+"0044_b.sql", "SELECT 1;\n")
		r.commit("repeated")
		out, code := r.check("")
		require.Equal(t, 1, code, out)
		require.Contains(t, out, "La siguiente migración debe ser la 0045 (llegó la 0044).")
	})
	t.Run("gap", func(t *testing.T) {
		r := newCIRepo(t, ciBase)
		r.write(migDir+"0046_a.sql", "SELECT 1;\n")
		r.commit("gap")
		out, code := r.check("")
		require.Equal(t, 1, code, out)
		require.Contains(t, out, "La siguiente migración debe ser la 0044 (llegó la 0046).")
	})
	t.Run("behind the last one", func(t *testing.T) {
		r := newCIRepo(t, ciBase)
		r.write(migDir+"0040_a.sql", "SELECT 1;\n")
		r.commit("behind")
		out, code := r.check("")
		require.Equal(t, 1, code, out)
		require.Contains(t, out, "La siguiente migración debe ser la 0044 (llegó la 0040).")
	})
	t.Run("two in a row", func(t *testing.T) {
		r := newCIRepo(t, ciBase)
		r.write(migDir+"0044_a.sql", "SELECT 1;\n")
		r.write(migDir+"0045_b.sql", "SELECT 1;\n")
		r.commit("two")
		out, code := r.check("")
		require.Equal(t, 0, code, out)
		require.Contains(t, out, "0045_b")
	})
}

func TestCheckMigrations_NoTransactionControl(t *testing.T) {
	for _, line := range []string{"BEGIN;", "commit;", "  Rollback ;  ", "\tBEGIN;"} {
		t.Run(strings.TrimSpace(line), func(t *testing.T) {
			r := newCIRepo(t, ciBase)
			r.write(migDir+"0044_x.sql", "SELECT 1;\n"+line+"\nSELECT 2;\n")
			r.commit("tx")
			out, code := r.check("")
			require.Equal(t, 1, code, out)
			require.Contains(t, out, "Las migraciones no llevan BEGIN/COMMIT: el aplicador ya usa una transacción.")
		})
	}
	t.Run("a word that only contains it is fine", func(t *testing.T) {
		r := newCIRepo(t, ciBase)
		r.write(migDir+"0044_x.sql", "-- BEGIN; is not allowed\nCREATE TABLE begin_x (id int);\n")
		r.commit("ok")
		out, code := r.check("")
		require.Equal(t, 0, code, out)
	})
}

func TestCheckMigrations_ReportsEveryProblem(t *testing.T) {
	r := newCIRepo(t, ciBase)
	r.write(migDir+"0043_b.sql", "changed\n")
	r.write(migDir+"0044_x.sql", "BEGIN;\n")
	r.commit("many")
	out, code := r.check("")
	require.Equal(t, 1, code, out)
	require.Contains(t, out, "ya está publicada")
	require.Contains(t, out, "BEGIN/COMMIT")
}
