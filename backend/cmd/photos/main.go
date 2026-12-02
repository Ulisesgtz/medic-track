// Command photos holds the operation tasks over the photos kept in the bucket (specs/084-fotos-cifradas-r2):
//
//	photos migrate [--apply] [--batch N] [--account ID]   move the photos still kept in the database to the bucket, encrypted
//	photos rekey [--apply] [--account ID]                 encrypt again, under the first key, what an older key encrypted
//	photos keygen                                         make a new key for PHOTO_AGE_IDENTITIES
//
// migrate and rekey need DATABASE_URL and the same variables as the API (PHOTOS_R2_*, R2_ACCOUNT_ID and PHOTO_AGE_IDENTITIES);
// the in-memory driver is refused here, because what it saves would be lost with the process. Without --apply they only count.
// migrate never empties a photo of the database before it has downloaded, decrypted and compared what it uploaded, so it can be
// interrupted and run again. They print only counts: never a name of an object, an id of a photo or a byte of one. keygen is the
// one that prints a secret: the private key, once; keep a copy outside every system (RESPALDOS.md).
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"syscall"

	"filippo.io/age"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	schema "github.com/Ulisesgtz/medic-track/backend/internal/migrate"
	"github.com/Ulisesgtz/medic-track/backend/internal/photos"
	"github.com/Ulisesgtz/medic-track/backend/migrations"
)

func main() { os.Exit(run(os.Args[1:], os.Stdout, os.Stderr)) }

const usage = "uso: photos migrate [--apply] [--batch N] [--account ID] | photos rekey [--apply] [--account ID] | photos keygen"

// session is what migrate and rekey work with.
type session struct {
	pool *pgxpool.Pool
	svc  *photos.Service
}

// open builds the session from the environment; tests replace it.
var open = openFromEnv

func openFromEnv(ctx context.Context) (*session, func(), error) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return nil, nil, fmt.Errorf("falta DATABASE_URL")
	}
	if os.Getenv("PHOTOS_DRIVER") != "" {
		return nil, nil, fmt.Errorf("PHOTOS_DRIVER no se usa aquí: lo guardado en memoria se perdería con el proceso")
	}
	settings, err := photos.LoadConfig(os.Getenv)
	if err != nil {
		return nil, nil, fmt.Errorf("configuración de fotos inválida")
	}
	if !settings.Enabled {
		return nil, nil, fmt.Errorf("%s", settings.Note)
	}
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, nil, fmt.Errorf("no se pudo abrir la base")
	}
	// These tasks read and write tables the newest migrations may have changed (spec 091).
	if err := schema.RequireCurrent(ctx, pool, migrations.FS); err != nil {
		pool.Close()
		return nil, nil, fmt.Errorf("%s", schema.SafeMessage(err))
	}
	svc, _, err := settings.Config.Open(pool)
	if err != nil {
		pool.Close()
		return nil, nil, fmt.Errorf("no se pudo preparar el almacenamiento")
	}
	return &session{pool: pool, svc: svc}, pool.Close, nil
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) < 1 {
		fmt.Fprintln(stderr, usage)
		return 2
	}
	switch args[0] {
	case "keygen":
		return keygen(stdout, stderr)
	case "migrate":
		return migrate(args[1:], stdout, stderr)
	case "rekey":
		return rekey(args[1:], stdout, stderr)
	}
	fmt.Fprintln(stderr, usage)
	return 2
}

func keygen(stdout, stderr io.Writer) int {
	id, err := age.GenerateX25519Identity()
	if err != nil {
		fmt.Fprintln(stderr, "no se pudo generar la llave")
		return 1
	}
	fmt.Fprintln(stdout, "Llave privada (ponla en PHOTO_AGE_IDENTITIES y guarda una copia FUERA de todo sistema; si se pierde, las fotos no se recuperan):")
	fmt.Fprintln(stdout, id.String())
	fmt.Fprintln(stdout, "Llave pública (no es secreta):")
	fmt.Fprintln(stdout, id.Recipient().String())
	return 0
}

// accountFlag reads --account: empty or a uuid.
func accountFlag(s string) (uuid.UUID, error) {
	if s == "" {
		return uuid.Nil, nil
	}
	return uuid.Parse(s)
}

func migrate(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("migrate", flag.ContinueOnError)
	fs.SetOutput(stderr)
	apply := fs.Bool("apply", false, "mover de verdad (sin esta bandera solo se cuentan)")
	batch := fs.Int("batch", 50, "fotos por tanda")
	account := fs.String("account", "", "limitar a una cuenta (para una primera corrida chica)")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	only, err := accountFlag(*account)
	if err != nil {
		fmt.Fprintln(stderr, "--account no es un id válido")
		return 2
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	s, closeFn, err := open(ctx)
	if err != nil {
		fmt.Fprintln(stderr, err.Error())
		return 2
	}
	defer closeFn()

	mover := &photos.Mover{Pool: s.pool, Svc: s.svc, Account: only}
	if !*apply {
		return countPending(ctx, mover, stdout, stderr)
	}
	return moveAll(ctx, mover, *batch, stdout, stderr)
}

// countPending is migrate without --apply: how many photos are still in the database, per table.
func countPending(ctx context.Context, mover *photos.Mover, stdout, stderr io.Writer) int {
	reps, err := mover.Count(ctx)
	if err != nil {
		fmt.Fprintln(stderr, err.Error())
		return 1
	}
	for _, r := range reps {
		fmt.Fprintf(stdout, "%s: %d fotos siguen en la base\n", r.Table, r.Pending)
	}
	fmt.Fprintln(stdout, "modo de prueba: no se movió nada; para moverlas de verdad, repite con --apply")
	return 0
}

// moveAll is migrate --apply.
func moveAll(ctx context.Context, mover *photos.Mover, batch int, stdout, stderr io.Writer) int {
	reps, err := mover.Migrate(ctx, batch)
	for _, r := range reps {
		fmt.Fprintf(stdout, "%s: %d movidas, %d siguen en la base, %d fallaron, %d cambiaron mientras tanto\n", r.Table, r.Migrated, r.Pending, r.Failed, r.Changed)
	}
	if err != nil {
		fmt.Fprintln(stderr, "se detuvo antes de terminar; vuelve a correrlo para seguir")
		return 1
	}
	if !photos.Done(reps) {
		fmt.Fprintln(stderr, "quedaron fotos sin mover; revisa y vuelve a correrlo")
		return 1
	}
	fmt.Fprintln(stdout, "listo: todas las fotos están en el bucket")
	return 0
}

func rekey(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("rekey", flag.ContinueOnError)
	fs.SetOutput(stderr)
	apply := fs.Bool("apply", false, "cifrar de nuevo de verdad (sin esta bandera solo se cuentan)")
	account := fs.String("account", "", "limitar a una cuenta")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	only, err := accountFlag(*account)
	if err != nil {
		fmt.Fprintln(stderr, "--account no es un id válido")
		return 2
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	s, closeFn, err := open(ctx)
	if err != nil {
		fmt.Fprintln(stderr, err.Error())
		return 2
	}
	defer closeFn()

	reps, err := (&photos.Rekeyer{Pool: s.pool, Svc: s.svc, Account: only}).Run(ctx, *apply)
	failed := 0
	for _, r := range reps {
		fmt.Fprintf(stdout, "%s: %d fotos, %d ya con la llave nueva, %d por cifrar de nuevo, %d fallaron\n", r.Table, r.Total, r.Current, r.Rekeyed, r.Failed)
		failed += r.Failed
	}
	if err != nil {
		fmt.Fprintln(stderr, "se detuvo antes de terminar; vuelve a correrlo para seguir")
		return 1
	}
	if !*apply {
		fmt.Fprintln(stdout, "modo de prueba: no se cifró nada de nuevo; para hacerlo, repite con --apply")
	}
	if failed > 0 {
		fmt.Fprintln(stderr, "algunas fotos no se pudieron leer o escribir; NO retires la llave vieja")
		return 1
	}
	return 0
}
