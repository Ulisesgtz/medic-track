# Plan de Implementación: Migraciones automáticas

**Rama**: `feature/091-migraciones-automaticas` | **Fecha**: 2026-12-02 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/091-migraciones-automaticas/spec.md`

## Resumen

El API aplica él mismo las migraciones pendientes al arrancar, antes de los procesos de fondo y del servidor. Así el orden «migración → despliegue» deja de depender del dueño.

- **El aplicador** es un paquete propio `internal/migrate` sobre `pgx/v5`, con las `.sql` embebidas en el binario (`backend/migrations/migrations.go`). Se eligió en vez de una biblioteca (research D1).
- **Cada migración** se aplica en una transacción junto con su fila en `schema_migrations`, y un `pg_advisory_lock` de sesión impide que dos copias la apliquen a la vez.
- **Si una migración falla**, el proceso termina con error: Railway conserva la versión anterior.
- **La base de DEV** (de la `0001` a la `0043`, aplicadas a mano) se reconoce sin ejecutar nada, después de comprobar un objeto por migración.
- **Un comando `cmd/migrate`** (`status`, `apply`) sustituye los ciclos `psql` del CI y de `scripts/e2e-local.sh`.
- **Un job de CI** («Migraciones») rechaza que se editen migraciones publicadas, los números mal puestos y el control de transacción, y avisa cuando un PR trae migraciones.

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.4 (backend); bash para la revisión del CI.

**Dependencias Principales**: `github.com/jackc/pgx/v5` v5.11.0 (ya está; `pgxpool`, `pgconn` para el protocolo simple), `embed` de la biblioteca estándar. **Ninguna dependencia nueva.**

**Almacenamiento**: PostgreSQL 18 (Railway en DEV y producción, `postgres:18` en el CI). Tabla nueva `schema_migrations`, creada por el aplicador y no por una migración numerada.

**Pruebas**:
- `go test` con bases propias por prueba en `internal/migrate` (`CREATE DATABASE` aleatoria);
- la revisión del CI probada con repositorios git temporales desde una prueba de Go (`scripts/check-migrations_test.go` o `internal/migrate/ci_check_test.go`, en el plan de tareas);
- las E2E existentes (sin cambios) validan que `cmd/migrate apply` deja el esquema correcto.

**Plataforma Objetivo**: servidor Linux (imagen distroless en Railway), CI en `ubuntu-latest`, y la computadora del dueño (Windows) para `cmd/migrate`.

**Tipo de Proyecto**: web-service (backend Go) + herramientas de CLI y CI.

**Objetivos de Rendimiento**: con la base al día, el arranque tarda como máximo 1 s más (SC-005): una consulta al registro y un candado.

**Restricciones**:
- ningún mensaje lleva la cadena de conexión ni los valores de las filas;
- las migraciones ya publicadas no se tocan (la `0032` se ejecuta quitándole sus líneas `BEGIN;`/`COMMIT;`, sin editar el archivo);
- las huellas se calculan con los fines de línea normalizados (Windows/CRLF).

**Escala/Alcance**: 43 migraciones hoy, una o dos réplicas del API, y unas 3 bases (DEV, producción y las de prueba).

## Verificación de la Constitución

| Principio / regla | Cómo se cumple |
|---|---|
| I. La app registra, nunca interpreta | Sin cambios para los padres ni en datos médicos. ✅ |
| II. Privacidad (LFPDPPP) | Los mensajes de error no llevan la cadena de conexión, `Detail` ni `Where` de Postgres (pueden traer valores de filas); `error_logs` recibe un mensaje fijo. Nada sale a terceros. ✅ |
| VI. Pruebas >90 % por paquete y E2E | `internal/migrate` con pruebas contra Postgres real (base vacía, DEV simulado, fallo, carrera ×20, huella, manual, `0032`); `cmd/migrate` delgado; las E2E del CI ahora preparan su base con el mecanismo nuevo. ✅ |
| Go: `context` primero, errores con `%w`, constructores, sin estado global mutable | El aplicador recibe `ctx`, `pool`, `fs.FS` y `Options`; la línea base es una lista inmutable. ✅ |
| Código en inglés, documentación en español | Paquete, tabla y columnas en inglés; mensajes de consola y documentación en español. ✅ |
| ub-mode (TDD, CRAP < 10, dryer, mutator) | Se aplica en el implement; `Up` se divide en funciones pequeñas para mantener el CRAP bajo. ✅ |
| Git: rama desde `develop`, PR a `develop` | `feature/091-migraciones-automaticas`. ✅ |
| Cada endpoint nuevo escribe por `*httpx.Responder` | No hay endpoints nuevos. N/A |

Sin violaciones. Se vuelve a verificar tras el diseño: sigue sin violaciones (la tabla `schema_migrations` no es una migración numerada, por diseño, y está justificada en research D5).

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/091-migraciones-automaticas/
├── spec.md
├── plan.md              # este archivo
├── research.md          # decisiones D1–D12
├── data-model.md        # schema_migrations, Migration, línea base
├── quickstart.md        # cómo comprobarlo de punta a punta
├── contracts/
│   ├── cli-migrate.md        # cmd/migrate status / apply
│   ├── startup.md            # comportamiento y mensajes al arrancar el API
│   └── ci-check.md           # revisión «Migraciones» del CI
└── tasks.md             # /speckit-tasks
```

### Código Fuente (raíz del repositorio)

```text
backend/
├── migrations/
│   ├── migrations.go             # NUEVO: package migrations; //go:embed *.sql; var FS embed.FS
│   └── 0001_…sql … 0043_…sql     # sin cambios
├── internal/migrate/             # NUEVO
│   ├── migrate.go                # Up, Status, RequireCurrent; Options; errores con tipo
│   ├── source.go                 # leer FS: número, nombre, huella (CRLF→LF), manual, limpiar BEGIN/COMMIT de la 0032
│   ├── registry.go               # schema_migrations: crear, leer, insertar
│   ├── lock.go                   # pg_try_advisory_lock en ciclo, con tope
│   ├── baseline.go               # línea base 0043 + un objeto por migración + comprobación
│   ├── report.go                 # mensaje seguro (sin valores) y fila job:startup
│   └── *_test.go                 # con bases propias por prueba
├── cmd/migrate/main.go           # NUEVO: status | apply [--include-manual]
├── cmd/api/main.go               # migrate.Up tras abrir el pool, antes de todo lo demás
├── cmd/photos/main.go            # migrate.RequireCurrent antes de escribir
└── cmd/accounts/main.go          # migrate.RequireCurrent antes de escribir

scripts/
├── check-migrations.sh           # NUEVO: revisión del CI
└── e2e-local.sh                  # el ciclo psql → go run ./cmd/migrate apply

.github/workflows/ci.yml          # «Apply migrations» ×2 → cmd/migrate; job nuevo «Migraciones»

DEPLOY.md, backend/CLAUDE.md, CLAUDE.md, BACKLOG.md, RESPALDOS.md (nota)
```

**Decisión de Estructura**: un paquete nuevo en `backend/internal/migrate` (con el mismo estilo que `internal/backup` e `internal/photos`) y un comando en `backend/cmd/migrate`. Las migraciones se embeben desde su propia carpeta, porque `go:embed` no admite `..`.

## Fases

- **Fase 0**: [research.md](research.md). Sin incógnitas abiertas.
- **Fase 1**: [data-model.md](data-model.md), [contracts/](contracts/) y [quickstart.md](quickstart.md).

## Riesgos

- **Hay que construir la lista de la línea base a mano** (un objeto por migración, de la `0001` a la `0043`). Si se elige mal un objeto, DEV podría no reconocerse. Mitigación: una prueba aplica las 43 en una base vacía, borra el registro y comprueba que la línea base las reconoce. Otra prueba quita el objeto de una migración y comprueba que no las reconoce.
- **Primer despliegue en DEV.** Si el esquema de DEV difiere de lo esperado, el API no arrancará y Railway seguirá con la versión anterior. Antes del merge, el dueño corre `go run ./cmd/migrate status` contra DEV (quickstart, paso 4): no cambia nada y dice si se reconocería.
- **Una migración se agrega antes de desplegar esta.** Se suma a la línea base (D6) en esta misma rama.

## Seguimiento de Complejidad

Sin violaciones que justificar.
