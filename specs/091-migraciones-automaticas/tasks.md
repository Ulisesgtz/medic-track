---

description: "Lista de tareas de la spec 091: migraciones automáticas"
---

# Tareas: Migraciones automáticas

**Entrada**: Documentos de diseño desde `/specs/091-migraciones-automaticas/`

**Prerrequisitos**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Pruebas**: Obligatorias. La constitución pide más de 90 % de cobertura por paquete y la sesión trabaja en ub-mode: TDD, CRAP < 10, `dryer` y `mutator`. Cada prueba **se ve en rojo antes** de escribir su código. Las pruebas de `internal/migrate` crean y borran su **propia base** (`CREATE DATABASE migrate_test_<aleatorio>`) con la conexión de `DATABASE_URL`.

**Organización**: Por historia de usuario. Las historias US1, US2 y US3 (todas P1) comparten el núcleo de la Fase 2.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: Se puede ejecutar en paralelo (archivos distintos, sin dependencias)
- **[Historia]**: A qué historia de usuario pertenece la tarea
- Rutas relativas a la raíz del repositorio

---

## Fase 1: Configuración

**Propósito**: Las migraciones dentro del binario y el andamiaje de pruebas.

- [X] T001 Crear `backend/migrations/migrations.go`. Contiene `package migrations`, `//go:embed *.sql` y `var FS embed.FS`, con un comentario en inglés: «embedded so the API binary carries its own migrations (spec 091)». Comprobar que `go build ./...` compila.
- [X] T002 Crear `backend/internal/migrate/testdb_test.go` con el helper `newTestDB(t) (*pgxpool.Pool, string)`:
  - abre `DATABASE_URL`, o hace `t.Skip` si está vacía;
  - crea la base `migrate_test_<hex aleatorio>` y devuelve un pool a ella;
  - en `t.Cleanup` cierra el pool y hace `DROP DATABASE … WITH (FORCE)`.
  - Lo usan todas las pruebas del paquete.

---

## Fase 2: Fundamental (núcleo del aplicador)

**Propósito**: Leer las migraciones, llevar el registro, tomar el candado y aplicar en una transacción. Bloquea US1 a US6.

- [X] T003 [P] Pruebas en `backend/internal/migrate/source_test.go` de la lectura del `fs.FS`, con `fstest.MapFS`. Deben cubrir:
  - número y nombre desde `NNNN_nombre.sql`;
  - orden ascendente;
  - rechazo de un nombre inválido o de un número repetido;
  - la huella SHA-256 calculada con `\r\n` → `\n`: el mismo contenido con CRLF y con LF da la misma huella;
  - `Manual` solo si la primera línea es exactamente `-- peditrack:manual`;
  - el SQL para ejecutar sin las líneas exactas `BEGIN;` / `COMMIT;` (con espacios alrededor), pero con la huella calculada sobre el original;
  - con el `migrations.FS` real: 43 migraciones de la 1 a la 43, sin huecos.
- [X] T004 Implementar `backend/internal/migrate/source.go`:
  - tipo `Migration{Version int; Name, SQL, Checksum string; Manual bool}`;
  - `Load(fsys fs.FS) ([]Migration, error)`;
  - `executableSQL(sql string) string`.
- [X] T005 [P] Pruebas en `backend/internal/migrate/registry_test.go`:
  - `ensureRegistry` crea `schema_migrations` con las columnas y el CHECK de `data-model.md` y es idempotente;
  - `readRegistry` en una base sin la tabla devuelve vacío sin crearla;
  - `insertRow` escribe `version`, `name`, `checksum`, `how` y `applied_at`.
- [X] T006 Implementar `backend/internal/migrate/registry.go`: `ensureRegistry`, `readRegistry` y `insertRow`, usando una `pgx.Tx` o una `*pgx.Conn` según el caso.
- [X] T007 [P] Pruebas en `backend/internal/migrate/lock_test.go`:
  - un segundo `acquireLock` en otra conexión espera mientras el primero lo tiene y lo obtiene al soltarse;
  - con un tope corto (200 ms) devuelve `ErrLockTimeout`;
  - si la conexión que lo tiene se cierra, el candado se libera.
- [X] T008 Implementar `backend/internal/migrate/lock.go`:
  - `acquireLock(ctx, conn, timeout) (release func(), error)` con `pg_try_advisory_lock(<constante int64 documentada>)` cada 1 s (inyectable para las pruebas) y `pg_advisory_unlock` al liberar;
  - el error `ErrLockTimeout`.
- [X] T009 [P] Pruebas en `backend/internal/migrate/apply_test.go` de `applyOne`:
  - aplica el SQL y anota la fila `executed` en la misma transacción;
  - con un SQL que falla a la mitad (dos sentencias, la segunda inválida), la base queda sin la primera y sin la fila;
  - acepta un archivo con varias sentencias y un cuerpo `$$ … ; … $$`.
- [X] T010 Implementar `backend/internal/migrate/apply.go`. `applyOne(ctx, conn, m)` hace `BEGIN`, ejecuta `conn.PgConn().Exec(ctx, executableSQL)` y lee todos sus resultados, inserta la fila y hace `COMMIT`; si algo falla, `ROLLBACK`. Devuelve un `*MigrationError{Version, Name, Err}`.

**Punto de control**: el núcleo aplica una migración de forma atómica y bajo candado.

---

## Fase 3: Historia de Usuario 1 - El servicio se pone al día solo al desplegarse (P1) 🎯 MVP

**Objetivo**: `migrate.Up` aplica lo pendiente en orden, y el API lo llama al arrancar.

**Prueba independiente**: base vacía → `Up` aplica las 43; un segundo `Up` no aplica nada; 20 `Up` simultáneos dejan cada versión aplicada una sola vez.

- [X] T011 [P] [US1] Pruebas en `backend/internal/migrate/up_test.go`:
  - base vacía con el `migrations.FS` real: quedan 43 filas `executed` y existe `accounts`;
  - un segundo `Up` no ejecuta nada (se ve en el `Log` inyectado);
  - con `MapFS` de 2 y luego 3 archivos, el segundo `Up` aplica solo la 3;
  - **SC-004**: 20 goroutines con su propio pool llaman `Up` a la vez sobre la misma base; cada versión queda una vez y ninguna devuelve error;
  - la base tiene una versión que el código no conoce: `Up` no falla y lo dice en el `Log`;
  - **SC-005**: con la base al día, `Up` tarda menos de 1 s.
- [X] T012 [US1] Pruebas de equivalencia de la `0032` en `backend/internal/migrate/up_test.go`. Una base preparada con `Up` y otra con las 43 aplicadas por el SQL original de cada archivo en una sola llamada de protocolo simple (como `psql -f`) deben tener el mismo esquema: tablas, columnas, funciones y triggers según `information_schema` y `pg_proc`/`pg_trigger`.
- [X] T013 [US1] Implementar `backend/internal/migrate/migrate.go`:
  - `Options{LockTimeout time.Duration; Log func(format string, args ...any); IncludeManual bool}`;
  - `Up(ctx, pool, fsys, opts) error`. Toma una conexión dedicada (`pool.Acquire`), crea el registro, toma el candado, **vuelve a leer** el registro, compara (las reglas de `data-model.md`) y aplica las pendientes en orden con `applyOne`.
  - La lógica va en funciones cortas para que el CRAP quede < 10.
- [X] T014 [US1] Conectar el arranque en `backend/cmd/api/main.go`:
  - justo después de `platform.NewPostgresPool` (línea ~89) y antes de `errorlog.NewRepository` y de cualquier `go …`, llamar `migrate.Up(ctx, pool, migrations.FS, …)` con `LockTimeout` de `MIGRATE_LOCK_TIMEOUT` (por omisión `2m`; un valor inválido es error de arranque) y `Log: log.Printf`;
  - si falla, `os.Exit(1)`, con el reporte de la T019;
  - documentar `MIGRATE_LOCK_TIMEOUT` en `backend/.env.example`, si existe.

**Punto de control**: el API arranca contra una base vacía y la deja al día.

---

## Fase 4: Historia de Usuario 2 - Si una migración falla, el servicio no arranca y lo dice (P1)

**Objetivo**: un fallo deja la base intacta, un mensaje seguro en la consola y una fila `job:startup`.

**Prueba independiente**: una migración rota → `Up` devuelve `*MigrationError`; la base y el registro quedan sin ella; `SafeMessage` no lleva `Detail`, `Where` ni la cadena de conexión; `error_logs` tiene una fila.

- [X] T015 [P] [US2] Pruebas en `backend/internal/migrate/up_test.go`:
  - `MapFS` con 1 buena y 2 rota: la 1 queda aplicada y anotada, la 2 no, y `Up` devuelve `*MigrationError{Version: 2}`;
  - al arreglar la 2 (otro contenido, nunca aplicada) y llamar `Up` de nuevo, se aplica.
- [X] T016 [P] [US2] Pruebas en `backend/internal/migrate/report_test.go`:
  - `SafeMessage` de un `*pgconn.PgError` con `Detail = "Key (email)=(a@b.c)"` y `Where` incluye código y mensaje, pero ni el `Detail` ni el `Where`;
  - un error que contiene una cadena `postgres://user:pass@host/db` no la incluye;
  - los mensajes de `ErrBaselineMismatch`, `ErrLockTimeout`, `ErrManualPending` y `ErrChecksumMismatch` coinciden con `contracts/startup.md`.
- [X] T017 [P] [US2] Pruebas de `ReportStartupFailure` en `backend/internal/migrate/report_test.go`:
  - con `error_logs` presente inserta una sola fila, con `endpoint = 'job:startup'`, el mensaje fijo de `data-model.md`, `http_status` y `account_id` nulos;
  - con una base sin `error_logs` no falla ni inserta;
  - respeta el tope de 3 s.
- [X] T018 [US2] Implementar `backend/internal/migrate/report.go`:
  - `SafeMessage(err) string`;
  - `ReportStartupFailure(ctx, pool, err)`, que hace un `INSERT` directo en `error_logs` si `to_regclass('public.error_logs')` existe, con archivo y línea del llamador;
  - los tipos de error con sus mensajes en español de `contracts/startup.md`.
- [X] T019 [US2] En `backend/cmd/api/main.go`, si `Up` falla: `migrate.ReportStartupFailure`, luego `log.Printf("migraciones: %s", migrate.SafeMessage(err))`, luego `os.Exit(1)`. Probarlo a mano con el paso 3 de [quickstart.md](quickstart.md).

**Punto de control**: un despliegue con una migración rota termina con código 1, sin tocar la base.

---

## Fase 5: Historia de Usuario 3 - DEV se adopta sin volver a correr lo que ya tiene (P1)

**Objetivo**: la línea base 0043 se reconoce solo si el esquema la tiene.

**Prueba independiente**: aplicar las 43, borrar `schema_migrations` y llamar `Up`; quedan 43 filas `baseline` y ninguna migración se ejecuta. Quitar un objeto hace que no se reconozca nada.

- [X] T020 [US3] Construir la lista `baselineObjects` en `backend/internal/migrate/baseline.go`:
  - **un** objeto (tabla o columna) por versión de la 1 a la 43, sacado de leer cada archivo de `backend/migrations/`;
  - de preferencia el más característico de cada una, p. ej. `0029` → tabla `child_device_links` y `0031` → columna `consultations.utc_offset_minutes`;
  - `BaselineVersion = 43`;
  - un comentario que explique que la lista no se toca nunca: las migraciones nuevas **no** se agregan, porque se aplican normalmente.
- [X] T021 [P] [US3] Pruebas en `backend/internal/migrate/baseline_test.go`:
  - la lista tiene exactamente las versiones 1 a 43, sin repetir;
  - cada objeto existe después de aplicar las 43 en una base nueva;
  - aplicar las 43 sin registro y llamar `Up` deja 43 filas `how = 'baseline'` con la huella de su archivo, sin ejecutar ningún SQL (se ve en el `Log`) y aplica una `0044` de prueba de un `MapFS` extendido;
  - si falta el objeto de la 29 (p. ej. `DROP TABLE child_device_links CASCADE`), `Up` devuelve `ErrBaselineMismatch` que nombra la 0029 y la tabla, y no inserta nada en el registro;
  - una base sin `accounts` aplica todo desde la 1;
  - con el registro **no** vacío, la línea base no se vuelve a evaluar.
- [X] T022 [US3] Implementar la detección y el reconocimiento en `backend/internal/migrate/baseline.go` y conectarlos en `Up` (`migrate.go`), dentro del candado: el registro está vacío, existe `accounts` y se cumple la comprobación, así que se insertan las 43 filas `baseline` en una transacción.

**Punto de control**: el primer arranque en DEV no ejecuta ninguna migración (SC-003).

---

## Fase 6: Historia de Usuario 4 - El PR avisa cuando trae una migración (P2)

**Objetivo**: el job «Migraciones» del CI (`contracts/ci-check.md`).

**Prueba independiente**: el script corrido sobre repositorios git temporales con cada caso del contrato.

- [X] T023 [P] [US4] Pruebas en `backend/internal/migrate/cicheck_test.go`. Desde Go, en un repositorio git temporal (`git init`, commits), se ejecuta `bash scripts/check-migrations.sh <base>` y se comprueba su salida y código de salida en cada fila de `contracts/ci-check.md`:
  - sin cambios;
  - una migración nueva válida (`::notice`);
  - una nueva manual;
  - una editada, una renombrada y una borrada;
  - un nombre inválido;
  - un número repetido y un hueco;
  - `BEGIN;` en una nueva;
  - un `migrations.go` cambiado (se ignora).
  - Se salta si `bash` o `git` no están.
- [X] T024 [US4] Implementar `scripts/check-migrations.sh` según `contracts/ci-check.md`: bash con `set -euo pipefail`, `git diff --name-status`, y `GITHUB_STEP_SUMMARY` solo si existe.
- [X] T025 [US4] Agregar el job `migrations-check` («Migraciones») a `.github/workflows/ci.yml`: solo en `pull_request`, con `fetch-depth: 0`, que corre el script con `origin/${{ github.base_ref }}`.

---

## Fase 7: Historia de Usuario 5 - Pruebas, E2E y CI usan el mismo mecanismo (P2)

**Objetivo**: un solo camino para aplicar migraciones (FR-012).

**Prueba independiente**: `scripts/e2e-local.sh e2e/inicio.spec.ts` pasa con la base preparada por `cmd/migrate apply`, y el CI pasa.

- [X] T026 [US5] Crear `backend/cmd/migrate/main.go` con el subcomando `apply [--include-manual]` (`contracts/cli-migrate.md`):
  - lee `DATABASE_URL` y llama `migrate.Up` con `Log` a stdout;
  - códigos de salida 0, 1 y 2;
  - nunca imprime la URL.
  - La lógica de argumentos y salida va en una función probable `run(args, env, stdout, stderr) int` con pruebas en `backend/cmd/migrate/main_test.go`.
- [X] T027 [US5] Reemplazar en `.github/workflows/ci.yml` los dos pasos «Apply migrations» (job `backend-coverage`, ~:41-48, y job `frontend-e2e`, ~:170-176) por `go run ./cmd/migrate apply` con `working-directory: backend`. Asegurar que Go esté configurado antes en el job E2E.
- [X] T028 [US5] Reemplazar en `scripts/e2e-local.sh` (~:82-84) el ciclo `psql -f` por `(cd "$ROOT/backend" && DATABASE_URL=<url de peditrack_e2e> go run ./cmd/migrate apply)`. Correr `scripts/e2e-local.sh e2e/inicio.spec.ts` y reportar el resultado real.
- [X] T029 [US5] Buscar en el repositorio cualquier otro lugar que aplique migraciones (`migrations/*.sql` en scripts, workflows o documentación ejecutable) y quitarlo o apuntarlo a `cmd/migrate`. `internal/consultation/edit_zone_test.go` se queda: lee la 0031 pero no migra.

---

## Fase 8: Historia de Usuario 6 - El dueño puede ver y aplicar a mano (P3)

**Objetivo**: `cmd/migrate status`, las manuales y `RequireCurrent` para los comandos de mantenimiento.

**Prueba independiente**: con una base con una pendiente manual, `status` la lista; `apply` se detiene; `apply --include-manual` la aplica.

- [X] T030 [P] [US6] Pruebas en `backend/internal/migrate/status_test.go` de `Status(ctx, pool, fsys) (Report, error)`:
  - estados `executed`, `baseline`, `pending`, `pending manual`, `changed` y `newer`;
  - con una base sin registro y la línea base completa, `WouldBaseline = true`;
  - con la línea base incompleta, los faltantes;
  - **no crea** `schema_migrations`.
- [X] T031 [P] [US6] Pruebas de las manuales en `backend/internal/migrate/up_test.go`:
  - con `MapFS` 1, 2 (manual) y 3, `Up` aplica la 1 y devuelve `ErrManualPending{2}` sin aplicar la 3;
  - con `IncludeManual`, aplica la 2 y la 3.
- [X] T032 [P] [US6] Pruebas de `RequireCurrent` en `backend/internal/migrate/require_test.go`: no da error si la base está al día; si hay alguna pendiente, incluida una manual, da un error que nombra la primera.
- [X] T033 [US6] (la comprobación de huella distinta, `ErrChecksumMismatch`, ya quedó hecha en la Fase 5 dentro de `Up`: `verifyChecksums` en `migrate.go`, con su prueba en `baseline_test.go`) Implementar `Status`, las manuales en `Up` y `RequireCurrent` en `backend/internal/migrate/` (`status.go`, `migrate.go`).
- [ ] T034 [US6] Agregar el subcomando `status` a `backend/cmd/migrate/main.go` con el formato de `contracts/cli-migrate.md`: una línea por migración, el resumen «N de M pendientes» y los avisos de línea base, huella y «más nueva». Pruebas en `main_test.go`.
- [ ] T035 [US6] Llamar `migrate.RequireCurrent` antes de escribir en `backend/cmd/photos/main.go` (`migrate` y `rekey`) y en `backend/cmd/accounts/main.go` (`reconcile-deleted`), con el mensaje «a la base le falta la 00NN: despliega el API o corre go run ./cmd/migrate apply» y el código de salida 1. Actualizar sus pruebas. `cmd/backup` no cambia.

---

## Fase 9: Pulido y aspectos transversales

- [ ] T036 [P] `DEPLOY.md`:
  - quitar todo paso «aplicar la `00NN` en DEV antes del merge / antes del backend»;
  - agregar la sección «Migraciones»: se aplican solas al arrancar, qué hacer si un despliegue falla por una migración, la regla «agregar antes que quitar» (la versión anterior convive unos minutos con el esquema nuevo), cómo marcar una manual y `cmd/migrate status` / `apply`, con la captura de `DATABASE_URL` por `Read-Host -AsSecureString`, nunca `-MaskInput`;
  - en «Antes de pasar a producción», el paso del quickstart 4 (`status` contra DEV antes del primer merge de esta funcionalidad).
- [ ] T037 [P] `backend/CLAUDE.md`: corregir «Schema, applied manually (no migration tool wired in yet)» y describir `internal/migrate`, `cmd/migrate`, `migrations.FS`, la línea base y que **una migración nueva no lleva BEGIN/COMMIT ni se edita una vez publicada**.
- [ ] T038 [P] `CLAUDE.md` (raíz): la línea de la spec 091 en «Current features» y, en «Conventions», que las migraciones se aplican solas al arrancar el API.
- [ ] T039 [P] `BACKLOG.md`: marcar como hechas «Proteger el orden migración → despliegue» y la línea «Migraciones automáticas» de «Lanzamiento a producción». `RESPALDOS.md`: una nota de que restaurar un respaldo trae `schema_migrations` y que el API aplica al arrancar lo que falte.
- [ ] T040 Correr de punta a punta [quickstart.md](quickstart.md), pasos 1, 2, 3, 5 y 6, y reportar la salida real. El paso 4, contra DEV, lo corre el dueño.
- [ ] T041 Verificación completa:
  - `cd backend && go vet ./... && go test ./... -cover`, con `internal/migrate` por encima de 90 %;
  - `govulncheck ./...`;
  - ub-mode: `crapper` (CRAP < 10), `dryer` y `mutator` sobre `internal/migrate`, registrados en el log de ub-mode;
  - `scripts/e2e-local.sh` con al menos `e2e/inicio.spec.ts` y `e2e/sin-conexion.spec.ts`.

---

## Dependencias y Orden de Ejecución

- **Fase 1** (T001, T002) va primero.
- **Fase 2** (T003 a T010) bloquea todo. Dentro de ella, cada prueba va antes de su código: T003 → T004, T005 → T006, T007 → T008, T009 → T010.
- **US1** (T011 a T014) depende de la Fase 2.
- **US2** (T015 a T019) depende de US1, porque T019 toca el mismo `main.go` que T014.
- **US3** (T020 a T022) depende de US1, porque cambia `Up`.
- **US4** (T023 a T025) es **independiente** del aplicador: se puede hacer en paralelo desde la Fase 1.
- **US5** (T026 a T029) depende de US1 y de US3, porque las bases de E2E son nuevas y la de DEV usará la línea base.
- **US6** (T030 a T035) depende de US1 y de US3. T034 depende de T026, porque es el mismo `main.go`.
- **Pulido** (T036 a T041) va al final.

### Oportunidades en paralelo

- T003, T005, T007 y T009 son pruebas en archivos distintos.
- US4 completa en paralelo con la Fase 2 y US1.
- T036 a T039 son documentación.
- T030, T031 y T032 son pruebas en archivos distintos.

## Estrategia de Implementación

1. **MVP = Fases 1 a 5** (US1 a US3, todas P1). El API se pone al día solo, falla limpio y adopta DEV. Con esto, el primer despliegue ya cumple SC-001 a SC-005.
2. Después **US5**, para que el CI y las E2E prueben el mismo camino, y **US4**, la revisión del PR.
3. Después **US6**: `status`, las manuales y `RequireCurrent`.
4. Commits chicos por tarea o par prueba-código y push de la rama conforme se avanza (ub-mode). PR a `develop` al terminar la Fase 9.
5. **Antes del merge**, el dueño corre `go run ./cmd/migrate status` contra DEV (quickstart, paso 4).
