# Backend Map — Go API

Module: `github.com/Ulisesgtz/medic-track/backend`. Router: `chi`. DB: PostgreSQL via `pgxpool`.

## Layout

One line per package; **every file, type, rule and spec is in `backend/MAP.md`**. Read the entry of the package you touch
(`grep -n "internal/<pkg>" backend/MAP.md`), never the whole file.

- `cmd/api/main.go`: Entry point: migrations first, then wiring of repos, services, handlers and router.
- `internal/account/`: Account + Child domain.
- `internal/reminder/` (spec 011): Dose reminders by Web Push.
- `internal/catalog/`: Public reference data: countries, states, symptoms.
- `internal/consultation/`: Consultation + Medication + Dose domain.
- `internal/authmw/`: `RequireSession` (Clerk token, 401) and `RequireOwner` (403).
- `internal/ownership/`: `OwnsAccount`/`OwnsChild`/`OwnsConsultation`.
- `internal/access/` (spec 032): What a session can do with a child, a consultation or a family's owner account.
- `internal/supplement/` (spec 033): Supplement routines of a child.
- `internal/appointment/` (spec 033, part 2): The next appointment of a consultation.
- `internal/childrecord/` (spec 073): The permanent record of a child.
- `internal/childmerge/`, `internal/childhidden/` (spec 074): Joining a child registered twice and hiding own children.
- `internal/illnesslog/` (spec 082): The illness log.
- `internal/vaccination/` (spec 046): The vaccination card of a child.
- `internal/cabinet/` (spec 062): The family's medicine cabinet.
- `internal/doctors/` (spec 099): The family's directory of doctors.
- `internal/documents/` (spec 103): Documents and studies of a child or of the person.
- `internal/doctorlink/`, `internal/securetoken/` (spec 105): Read-only link for the pediatrician.
- `internal/childprofile/` (spec 064): Correcting a child's own data.
- `internal/growth/` (spec 063): A child's growth record.
- `internal/legal/` (spec 111): Versions of the Terms, the privacy notice and the acceptance boxes.
- `internal/imagecheck/` (spec 046): `LooksLike(b)`: is it really an image.
- `internal/family/` (spec 032): The family itself.
- `internal/childdevice/` (spec 047): The child's own phone.
- `internal/historyexport/` (spec 050): The data of the history's PDF.
- `internal/ratelimit/` (spec 037): In-memory per-process limit per client address.
- `internal/health/` (spec 072): `GET`/`HEAD /healthz` for Railway's healthcheck and the external monitor.
- `internal/clienterror/` (spec 072): The app's own error reports.
- `internal/server/`: The router: every route and its access guard.
- `internal/httpx/`: `Responder`: the only way to write a JSON response.
- `internal/errorlog/`: The `error_logs` table: write, list and summary.
- `internal/ops/` (spec 021): Read-only queries over `error_logs` for the team that runs the service, not for parents.
- `internal/retention/` (spec 021): Daily purge of `error_logs`.
- `internal/errordigest/` (spec 039): The weekly error digest by e-mail, for the team that runs the service.
- `internal/mailer/` (spec 040): Everything that sends e-mail.
- `internal/payments/` (spec 045): The plan's charge with Mercado Pago.
- `internal/jobreport/` (spec 018): `Reporter` (`New(recorder, job)`): what fails in a background process goes to `error_logs`.
- `internal/backup/`, `cmd/backup/` (spec 069): The daily backup of the database, in a cron service of its own.
- `internal/accountdeletion/` (spec 070): Deleting an account and everything of it.
- `internal/deletionstate/` (spec 070): The one SQL definition of "this account asked to delete itself and it isn't done".
- `internal/dataexport/` (spec 070): Download all my data.
- `cmd/accounts/` (spec 070): `go run ./cmd/accounts reconcile-deleted`, after restoring a backup.
- `internal/objectstore/` (spec 084): The S3/R2 client, extracted from `internal/backup` and shared with the photos.
- `internal/photos/` (spec 084): The photos kept encrypted in a bucket.
- `cmd/photos/` (spec 084): `go run ./cmd/photos migrate`, `rekey` and `keygen`.
- `internal/docs/`: Generated OpenAPI/Swagger docs.
- `internal/migrate/` (spec 091): The schema migrator.
- `cmd/migrate/` (spec 091): `go run ./cmd/migrate status` and `apply`.
- `migrations/*.sql`: Schema, applied by `internal/migrate` when the API starts.

Consultation rules that are easy to break (dose status, ending and extending a treatment, record-only, free-plan checks, history search, symptoms) are in `backend/MAP.md`, «Consultation rules»: read them before touching `internal/consultation`.

## Writing a migration (specs/091)

- A new migration is `backend/migrations/NNNN_name.sql` (the next number, lowercase name with underscores). **It has no `BEGIN;` nor `COMMIT;`**: the applier already runs each file in one transaction together with its registry row. The CI job «Migraciones» (`scripts/check-migrations.sh`) checks the name, the numbering and this.
- **Never edit, rename or delete a migration once it is published** (merged to `develop`): its checksum is in the registry of every environment and the API refuses to start on a changed one (`ErrChecksumMismatch`). A mistake is fixed with a **new** migration.
- **Add before you remove**: the previous version of the API serves for a few minutes against the new schema while Railway replaces it, so a migration only adds (tables, nullable or defaulted columns, indexes). Dropping or renaming a column takes two deploys: first an API that no longer uses it, then the migration that drops it.
- A migration that must not run by itself (a huge `UPDATE`, an index to build in a quiet window) has the exact first line `-- peditrack:manual`; the API stops its start before it until the owner runs `go run ./cmd/migrate apply --include-manual`.
- **Never add an object of a new migration to `baselineObjects`** (`baseline.go`): that list only describes what DEV already had when the applier was introduced.
- `cmd/photos` (`migrate`, `rekey`) and `cmd/accounts` (`reconcile-deleted`) call `migrate.RequireCurrent` first and refuse to run on a database that lacks a migration; any new maintenance command that writes tables should do the same. `cmd/backup` does not (it restores into an empty database).
- The test database of `go test` still needs its schema: run `go run ./cmd/migrate apply` against `DATABASE_URL` (it is idempotent) instead of `psql -f`.

## Rules every change must keep (detail in `backend/MAP.md`, same titles)

- **Names**: the format is checked in the application (`namePattern` here, `NAME_PATTERN` in the frontend; change both). The database checks length only.
- **Child limit by plan**: `ChildLimit(plan)` in `internal/account/service.go` and `FREE_PLAN_CHILD_LIMIT` in the frontend; change both.
- **A new table that hangs from `accounts` or `children`** gets its step in `purgeSteps` (`internal/accountdeletion/purge.go`) and its place in `internal/dataexport/collect.go`; the column that says who marked or created something is nullable.
- **A route that must keep working** for an account scheduled for deletion, or one that has not accepted the legal documents, is added to `AllowedWhilePending` of `internal/accountdeletion` or `internal/legal`. Every other one answers 409.
- **Locks**: `FOR NO KEY UPDATE` on the account row, account first, then everything else. Never a new `FOR UPDATE` (guarded by `internal/lockorder`).
- **A query filtered by account, child or consultation needs an index that serves it without extra conditions.** A partial index (`WHERE status = 'active'`) does not serve a query that lacks that condition: check with `EXPLAIN`. Never join `accounts` with an `OR`; use a `UNION` of the ids.

## Sharing with the family (specs/032)

Levels `None < Mark < Full` (`internal/access`). The first mark of a dose wins; only its author or a `Full` takes it back. Reminders go to each person with access, once per dose and person. A family whose owner is not `paid` is read-only, not blocked. Never send an e-mail address where a first name is enough. Before touching family, doses or reminders read `backend/MAP.md`, «Sharing with the family».

## Automatic error logging (specs/002)

- **Every handler takes a `*httpx.Responder` in its constructor and writes ALL its JSON through it** (`h.responder.WriteJSON`/`WriteJSONError`, `accountID` or `nil`). There is no other way; every 4xx/5xx lands in `error_logs` by itself.
- A UUID from the route: `id, ok := h.responder.RouteUUID(w, r, "childId", notFoundBody, accountID); if !ok { return }`, called from each handler.
- `error_logs` never stores an e-mail or a health text, only `account_id`.
- `WriteJSONErrorUnlogged` only for what anyone can provoke without a session or a valid token (or a limit of spec 114).
- Background processes report through `internal/jobreport`. Detail in `backend/MAP.md`, «Automatic error logging».

## API docs (Swagger)

Every handler (`account`, `catalog`, `consultation`, `reminder` — every route registered in `internal/server/router.go` has its `@Router`) carries `@Summary`/`@Param`/`@Success`/`@Failure`/`@Router` doc comments (swaggo/swag syntax) directly above the function. The Swagger UI is served at `http://localhost:8080/swagger/index.html` when the API is running on a developer's machine (a deployed API does not serve it unless `SWAGGER_ENABLED=true`, `server.SwaggerEnabled`, specs/037) (`go run ./cmd/api`) — use it to explore endpoints, payload/response shapes, and to try requests live against your local DB.

**After changing any handler's request/response types or doc comments**, regenerate the docs:

```bash
go run github.com/swaggo/swag/cmd/swag init -g cmd/api/main.go -o internal/docs --pd
```

CI fails the build if `internal/docs/` is stale relative to the annotations (it re-runs the same command and diffs the output), so always commit the regenerated files together with the handler change.

## Environment

The full table of environment variables (what each does, defaults, which are secrets) is in **`backend/MAP.md`, «Environment»**. Never print or commit their values.

## Known vulnerabilities (specs/037)

CI runs `govulncheck` (blocking: only vulnerabilities in code the API calls). Locally: `go install golang.org/x/vuln/cmd/govulncheck@latest && govulncheck ./...` from `backend/`. Most findings are fixed by raising `go` in `go.mod` (standard library) or `go get <module>@<fixed version> && go mod tidy`; the Dockerfile's `golang:1.27-alpine` follows the latest patch.

## Running tests

```bash
export DATABASE_URL="postgres://root:abcd1234@localhost:5432/pediTrack?sslmode=disable"  # local dev creds
go test ./... -cover
```

Coverage target: >90% per package (Principio VI of the constitution). `cmd/api` itself has 0% coverage (wiring-only) and is excluded from the CI coverage gate **permanently** (owner's decision, 2026-12-08: no wiring test).
