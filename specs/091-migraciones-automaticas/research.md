# Investigación: Migraciones automáticas (spec 091)

Hechos del código en que se apoya (revisados el 2026-12-02):

- El API abre la base con `pgx/v5` (`pgxpool`, `internal/platform/db.go`), en `cmd/api/main.go:89`, y después arranca ~10 procesos de fondo y el servidor HTTP (`:387`). No hay ningún paso de migraciones.
- `go.mod` no tiene herramienta de migraciones. `//go:embed` ya se usa (`internal/family/emailcontent.go`).
- La imagen final del API (`backend/Dockerfile`, etapa `api`, distroless) solo copia el binario: las `.sql` **no** llegan a la imagen.
- Las pruebas del backend (~30 helpers `testPool`) comparten una base (`DATABASE_URL`) que el CI prepara con `psql -f` en un ciclo **sin `ON_ERROR_STOP`** (`ci.yml:41-48` y `:170-176`); `scripts/e2e-local.sh:82` usa el mismo ciclo con `ON_ERROR_STOP=1`.
- Ninguna de las 43 migraciones es idempotente. Solo la `0032` trae `BEGIN;`/`COMMIT;` (líneas 5 y 59) y es la única con un cuerpo `$$ … $$` (función plpgsql con `;` adentro).
- `error_logs` se escribe con `errorlog.Repository.Create` (síncrono) o con `jobreport.Reporter` (asíncrono, agrupa cada 15 min).
- Otros programas que abren la base: `cmd/backup` (respaldar/restaurar), `cmd/photos` (migrate/rekey), `cmd/accounts` (reconcile-deleted).

## D1. Aplicador propio y mínimo (no una biblioteca)

- **Decisión**: un paquete propio `internal/migrate` (~300 líneas) sobre `pgx/v5`, con las migraciones embebidas en el binario.
- **Justificación**:
  - lo que la spec pide fuera de lo común (reconocer DEV con comprobación del esquema, migraciones «manuales» en el archivo, huella que impide editar, mensaje fijo en `error_logs`) habría que escribirlo encima de cualquier biblioteca;
  - el núcleo (candado, transacción, registro) es poco código y se prueba completo contra Postgres real;
  - no suma una dependencia a `govulncheck`.
- **Alternativas consideradas**:
  - **golang-migrate**: estado de «dirty» que obliga a intervenir a mano, una tabla propia sin huella ni modo «reconocida», archivos `up`/`down` (habría que renombrar las 43) y dependencias de varios drivers.
  - **goose**: anotaciones `-- +goose Up` en cada archivo (habría que editar las 43 ya publicadas, justo lo que la spec prohíbe) y su propio modelo de versión.
  - **tern**: es de la familia pgx, pero usa plantillas y una tabla de versión única sin historial.

## D2. Migraciones embebidas

- **Decisión**: `backend/migrations/migrations.go` (paquete `migrations`) con `//go:embed *.sql` y `var FS embed.FS`. El API, `cmd/migrate` y las pruebas leen de ahí.
- **Justificación**:
  - la imagen distroless no tiene las `.sql`, y así no cambia el `Dockerfile`;
  - el binario y sus migraciones siempre son de la misma versión.
- **Alternativa rechazada**: copiar la carpeta a la imagen y leerla de disco. Abre la posibilidad de que el binario y los archivos no coincidan.

## D3. Ejecutar cada archivo completo en una transacción del aplicador

- **Decisión**: en una sola conexión dedicada, para cada migración pendiente:
  1. `BEGIN`;
  2. el archivo entero con el protocolo simple (`conn.PgConn().Exec`, que acepta varias sentencias, `$$` incluidos);
  3. `INSERT` en el registro;
  4. `COMMIT`.
  - Si algo falla, `ROLLBACK`.
- **La `0032`**: antes de ejecutar, el aplicador quita las líneas que son exactamente `BEGIN;` o `COMMIT;`. Sin eso, su `COMMIT` cerraría la transacción antes de anotar la migración. Las **migraciones nuevas no pueden** traer control de transacción: la revisión del CI lo rechaza (D8), así que esa limpieza solo existe por la `0032`. Una prueba fija que el resultado de la `0032` es el mismo esquema que hoy.
- **Justificación**: el protocolo simple ejecuta el archivo tal cual lo hace `psql -f`, incluidos los cuerpos `$$`. No hace falta partir el archivo por `;`, que rompería la función de la `0032`.
- **Alternativa rechazada**: partir por sentencias. Es frágil con `$$`, comentarios y cadenas.

## D4. Candado: `pg_advisory_lock` de sesión en la conexión dedicada

- **Decisión**:
  - en la conexión de D3, `pg_try_advisory_lock(<constante>)` en un ciclo cada 1 s, hasta 2 min (`MIGRATE_LOCK_TIMEOUT`, por omisión `2m`);
  - con el candado, se **vuelve a leer** el registro y se aplica lo que falte;
  - al terminar, `pg_advisory_unlock` y se cierra la conexión;
  - si se agota el tiempo, el arranque falla con «otra copia está migrando desde hace más de 2 min».
- **Justificación**:
  - el candado vive con la sesión: si el proceso muere, Postgres lo suelta solo;
  - releer después de tomarlo hace que la segunda copia no aplique nada (FR-004).
- **Alternativa rechazada**: `LOCK TABLE` sobre el registro. La tabla puede no existir todavía en una base vacía.

## D5. Registro `schema_migrations`

- **Decisión**: la tabla la crea el propio aplicador (`CREATE TABLE IF NOT EXISTS`) antes de leerla; **no** es una migración numerada. Columnas en `data-model.md`.
- **La huella** es SHA-256 del contenido con los fines de línea normalizados a `\n`. Así una copia con CRLF en Windows no cambia la huella.
- **Justificación**: el registro tiene que existir antes de la primera migración, y en DEV antes de reconocer las 43.

## D6. Reconocer DEV (línea base 0043) con comprobación

- **Condición**: el registro está vacío y existe la tabla `accounts`, creada por la `0001`.
- **Comprobación**:
  - el aplicador revisa una lista fija en el código (`baseline.go`): al menos **un objeto por migración** de la `0001` a la `0043` (una tabla o una columna nueva de cada una, sacada de leer cada archivo);
  - la consulta es sobre `information_schema`.
- **Resultado**:
  - **todo presente**: inserta las 43 con `how = 'baseline'` en una transacción y sigue con las posteriores;
  - **falta algo**: no reconoce nada, no arranca y dice «la base tiene tablas de la aplicación pero le falta lo de la 0029 (tabla `child_device_links`); aplícala a mano o revisa la base».
- **Si el registro está vacío y `accounts` no existe** (producción, pruebas): aplica todas desde la `0001`.
- **Justificación**: la spec (FR-006) pide no reconocer a ciegas. Una tabla o columna por migración detecta justo el error de la `0029`, que ya pasó.
- **Alternativas rechazadas**:
  - un comando manual de «baseline»: otro paso del dueño, que es lo que se quiere quitar;
  - comparar el esquema completo con `pg_dump`: lento y frágil.

## D7. Migraciones manuales

- **Decisión**: una migración es manual si su primera línea es exactamente `-- peditrack:manual`.
- **Al arrancar**: si la primera pendiente es manual, el API no arranca y dice «la 00NN es manual: aplícala con `go run ./cmd/migrate apply --include-manual`». Las pendientes posteriores tampoco se aplican, para conservar el orden.
- **`cmd/migrate apply`**: sin `--include-manual` se detiene igual; con la opción, la aplica.
- **Justificación**: queda escrito en el propio archivo y lo ve quien revisa el PR. La revisión del CI (D8) lo señala.

## D8. Revisión del CI «Migraciones»

- **Decisión**: un job nuevo en `ci.yml`, solo en `pull_request`, con `fetch-depth: 0`. Corre `scripts/check-migrations.sh "origin/$GITHUB_BASE_REF"`, un script de bash probado con `bats` o con una prueba de Go que lo invoque. El script, sobre `git diff --name-status <base>...HEAD -- backend/migrations/`:
  - **Falla si**:
    - hay `M`, `R` o `D` de un `.sql` que existe en la base;
    - un archivo nuevo no se llama `NNNN_nombre.sql`;
    - los números nuevos se repiten, no siguen al último de la base o dejan huecos;
    - un archivo nuevo tiene una línea `BEGIN;`, `COMMIT;` o `ROLLBACK;`.
  - **Pasa con un aviso**: si hay archivos nuevos, escribe en el resumen del job y como anotación `::notice::` «Este PR trae la 0044 (se aplica sola al desplegarse)», y «es MANUAL» si lo es.
- **También** se agrega `migrations.go` a la lista de lo que el script ignora.
- **Justificación**: no necesita permisos de escritura en el PR (sin comentarios automáticos), y un job en rojo bloquea el merge.

## D9. Arranque del API y errores

- **Orden**: en `cmd/api/main.go`, justo después de abrir el pool (`:89`) y **antes** de `errorlog.NewRepository`, los procesos de fondo y el servidor: `migrate.Up(ctx, pool, migrations.FS, migrate.Options{...})`.
- **Si falla**:
  - **Consola**: `log.Printf("migraciones: falló la %s: %v", nombre, errSinValores)`. El error de pgx se reduce a su código y mensaje (`pgconn.PgError.Code` y `.Message`), **sin** `Detail` ni `Where`, que pueden traer valores de filas, y nunca la cadena de conexión.
  - **`error_logs`**: si la tabla existe, una fila con `Repository.Create` (síncrono, con un tope de 3 s), `endpoint = job:startup` y el mensaje fijo «no se aplicó la migración 0044_nombre» (sin el texto de la base).
  - **Salida**: `os.Exit(1)`.
- **Healthcheck**: Railway espera `/healthz`. Mientras se migra, el servidor todavía no escucha y el healthcheck espera (por omisión hasta 300 s). Si el proceso termina con error, Railway conserva la versión anterior.

## D10. Pruebas, CI y E2E con el mismo mecanismo

- **Comando**: `cmd/migrate` (nuevo) con `status` y `apply [--include-manual]`, que lee `DATABASE_URL`.
- **CI**: los dos pasos «Apply migrations» pasan a `go run ./cmd/migrate apply` (desde `backend/`).
- **`scripts/e2e-local.sh`**: igual, contra la base `peditrack_e2e`.
- **Pruebas de `internal/migrate`**: cada prueba crea una base propia (`CREATE DATABASE migrate_test_<aleatorio>`, que se borra al terminar) usando la conexión de `DATABASE_URL`. Así prueban base vacía, DEV simulado (`0001`…`0043` aplicadas sin registro), fallo, carrera (20 arranques simultáneos, SC-004), huella cambiada y migración manual.
- **El resto de las pruebas** del backend sigue usando la base compartida, preparada por `cmd/migrate apply` en el CI.
- **Resultado**: no queda en el repositorio otro lugar que aplique migraciones (FR-012). `edit_zone_test.go` lee la `0031` para reutilizar un `UPDATE`, pero no aplica migraciones, así que se queda.

## D11. Comandos de mantenimiento

- **Decisión**: `migrate.RequireCurrent(ctx, pool, migrations.FS)` devuelve un error si falta alguna migración que el binario conoce, incluida una manual pendiente.
- **Lo llaman**: `cmd/photos` (`migrate` y `rekey`) y `cmd/accounts` (`reconcile-deleted`), antes de escribir.
- **`cmd/backup` no cambia**:
  - el respaldo copia la base tal cual, `schema_migrations` incluida;
  - restaurar devuelve el registro junto con el esquema;
  - después de restaurar, el API arranca y aplica lo que falte si el respaldo era de antes de una migración.

## D12. Documentación

- **`DEPLOY.md`**: se quita todo «aplicar la `00NN` en DEV antes del merge». Se agrega «Migraciones», que cubre:
  - se aplican solas al arrancar;
  - qué hacer si un despliegue falla por una migración;
  - la regla «agregar antes que quitar»;
  - cómo marcar una migración como manual;
  - `cmd/migrate status` y `apply`.
- **Otros documentos**: `backend/CLAUDE.md:70` («applied manually») se corrige; `CLAUDE.md` gana la línea de la 091; `BACKLOG.md` marca hechas «Proteger el orden migración → despliegue» y la línea de Lanzamiento.
- **`RESPALDOS.md`**: solo una nota (restaurar trae el registro).
