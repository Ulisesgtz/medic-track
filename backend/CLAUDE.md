# Backend Map — Go API

Module: `github.com/Ulisesgtz/medic-track/backend`. Router: `chi`. DB: PostgreSQL via `pgxpool`.

## Layout

One line per package; **the full description of every file (types, functions, rules, specs) is in `backend/MAP.md`** — read the entry of the package you touch (`grep -n "internal/<pkg>" backend/MAP.md`).

| Path | What's there |
|---|---|
| `cmd/api/main.go` | Entry point: wires DB pool, **applies the pending migrations (`migrate.Up`, spec 091) before anything else**, repos/services/handlers, chi router, CORS, routes |
| `internal/account/` | Account + Child domain: signup, freemium limit, name validation, reading an account and adding a child to an existing one (specs/003-home-listado-hijos) |
| `internal/reminder/` (spec 011) | Dose reminders by Web Push. |
| `internal/catalog/` | Read-only reference data, all public: country/state catalog (`GET /catalog/countries`, `GET /catalog/countries/{code}/states`) and the **symptoms catalog** (`GET …` |
| `internal/consultation/` | Consultation + Medication + Dose domain (specs/004-detalle-consulta-hijo): registering a medical visit and marking doses as taken. |
| `internal/authmw/` | `RequireSession` (verifies the Clerk token → 401 through the `Responder`) and `RequireOwner(responder, param, check)` (403 unless the session owns the resource in the … |
| `internal/ownership/` | The three ownership queries (`OwnsAccount`/`OwnsChild`/`OwnsConsultation`), each one `EXISTS` over `accounts.clerk_user_id` and the resource's account … |
| `internal/access/` (spec 032) | **What a session can do with a child, a consultation or a family's owner account** — a *level*, not a yes/no: `None < Mark < Full`. |
| `internal/supplement/` (spec 033) | **Supplement routines of a child.** `schedule.go`/`status.go`/`validate.go` are pure (`Generate` the dose instants of a routine in its fixed local zone, `StatusAt` = the … |
| `internal/appointment/` (spec 033, part 2) | **The next appointment of a consultation** (not a medical record: editable, never deleted). |
| `internal/childrecord/` (spec 073) | **The permanent record of a child** (allergies, blood type, conditions, pediatrician, a general note), written by the family as they wish. |
| `internal/childmerge/`, `internal/childhidden/` (spec 074) | **Joining a child registered twice and hiding own children.** `childhidden.HiddenSQL`/`NotHiddenChildSQL` is the one definition of «hidden»: `children.hidden_at` set … |
| `internal/illnesslog/` (spec 082) | **The illness log**: dated entries of temperature (°C, one decimal), the place where it was taken, symptoms of the catalog and a note, for a child **or** for the person … |
| `internal/vaccination/` (spec 046) | **The vaccination card of a child.** `validate.go` is pure (`Validate(in, birth, today)`: exactly one of `vaccine_code`/`custom_name`, name 1–100, dose 1–20, lot ≤ 60, … |
| `internal/cabinet/` (spec 062) | **The family's medicine cabinet.** It belongs to the family's **owner account** (`medicine_cabinet_items.account_id`, migration `0033`); the routes are `GET/POST …` |
| `internal/doctors/` (spec 099) | **The family's directory of doctors.** Belongs to the family's **owner account** (`family_doctors.account_id`, migration `0045`, which also adds … |
| `internal/documents/` (spec 103) | **Documents and studies** of a child or of the person (`documents`, `document_files`, `document_links`; a document has a title, a type, a study date, place and note, up … |
| `internal/doctorlink/`, `internal/securetoken/` (spec 105) | Read-only link for the pediatrician: `doctor_links` (migration 0047). Only the **SHA-256** of the token is stored (`securetoken.NewToken/Hash/ParseToken`). Tutor-only: create under `fullChild`, list/revoke under `OnChildAsTutor` (owner or active Tutor whatever the plan, FR-024; Caregiver and Child 403); **public** `POST /doctor-links/view` outside Clerk with the strict limiter, answering `no-store`, `no-referrer`, `noindex`, and every failure as an unlogged 404 `link_unavailable`. Details in `MAP.md`. |
| `internal/childprofile/` (spec 064) | **Correcting a child's own data.** `PUT /children/{childId}` (`fullChild`, never under `/child-device`) with the whole child (`firstName`, `lastName`, `birthDate`, … |
| `internal/growth/` (spec 063) | **A child's growth record.** `growth_measurements` (migration `0034`; composite FK `(child_id, account_id)` like `vaccine_records`; `measured_on`, `weight_kg …` |
| `internal/legal/` (spec 111) | Versions of the Terms, the privacy notice and the acceptance boxes (texts in the binary), who accepted which, the public `GET /legal/*`, and the refusal to start with a draft (`LEGAL_ALLOW_DRAFTS`). |
| `internal/imagecheck/` (spec 046) | `LooksLike(b)`: whether the first bytes are a JPEG, PNG, GIF, WebP or HEIC/HEIF image — the one check the prescription photo (`consultation`) and the card photos … |
| `internal/family/` (spec 032) | The family itself. |
| `internal/childdevice/` (spec 047) | **The child's own phone.** `token.go` (`NewToken` 32 random bytes base64url, `Hash` SHA-256, `ParseToken`), `links.go` (`Create` in one transaction that locks the … |
| `internal/historyexport/` (spec 050) | **The data of the history's PDF** (the PDF itself is made in the browser). |
| `internal/ratelimit/` (spec 037) | In-memory per-process limit per client address: `Limiter` (fixed window), `ClientIP(r, hops)` (the entry `hops` from the END of `X-Forwarded-For`, because the proxy … |
| `internal/health/` (spec 072) | `GET`/`HEAD /healthz` for Railway's healthcheck and the external monitor (Better Stack): `Checker` (the `Pinger` is `*pgxpool.Pool`; a 2 s ping, the answer reused for 5 … |
| `internal/clienterror/` (spec 072) | **The app's own error reports**: `POST /client-errors` (public, `Authorization` ignored, 2 KiB body, unknown fields refused). |
| `internal/server/` | `NewHandler(Deps)` (spec 072) is the **root router** `cmd/api` serves: it registers `/healthz` first (no logger, CORS or limit) and mounts `NewRouter(Deps)` at `/`. |
| `internal/httpx/` | `Responder` (constructed via `NewResponder(recorder)`) — `WriteJSON`/`WriteJSONError` methods used by both `account` and `catalog` handlers; every 4xx/5xx response it … |
| `internal/errorlog/` | `Entry` model + `Repository.Create` — persists rows in `error_logs` (specs/002-registro-log-errores); spec 021 adds `List` (keyset paging, `Filter`), `Summary` and … |
| `internal/ops/` (spec 021) | Read-only queries over `error_logs` **for the team that runs the service, not for parents**: `Handler.ListErrorLogs` (`GET /ops/error-logs`: newest first, `since` … |
| `internal/retention/` (spec 021) | `Run`/`RunEvery`: purges `error_logs` at start and every 24 h, batches of `BatchSize` (1000) with `errorlog.Repository.DeleteOlderThan` (`DELETE … WHERE id IN (SELECT … …` |
| `internal/errordigest/` (spec 039) | **The weekly error digest by e-mail**, for the team that runs the service. |
| `internal/mailer/` (spec 040) | **Everything that sends e-mail.** `sender.go` (`Message` with optional `HTML`, `Sender`, `ResendSender` — `POST /emails`, 15 s, **no redirects**, `SendError{Retryable, …` |
| `internal/payments/` (spec 045) | **The plan's charge with Mercado Pago.** `Provider` interface (`CreateSubscription`, `GetSubscription`, `GetAuthorizedPayment`, `GetPayment`, `CancelSubscription`) with … |
| `internal/jobreport/` (spec 018) | `Reporter` (`New(recorder, job)`): what fails in a **background process** goes to `error_logs` with `endpoint = job:<name>`, no HTTP status, the caller's file/line and a … |
| `internal/backup/`, `cmd/backup/` (spec 069) | **The daily backup of the database**, in a cron service of its own (the `backup` stage of `backend/Dockerfile` on `postgres:18-alpine`, chosen with the variable … |
| `internal/accountdeletion/` (spec 070) | **Deleting an account and everything of it.** `repository.go` (`Repository` over `account_deletions`: `Open`/`OpenForClerkUser`, `request`, `Cancel`, `nextDue`; … |
| `internal/deletionstate/` (spec 070) | The **one SQL definition** of "this account asked to delete itself and it isn't done" (`OpenSQL`, `PendingAccountSQL`, `ScheduledForSQL`). |
| `internal/dataexport/` (spec 070) | **Download all my data.** `collect.go` (`Collect(ctx, pool, scope, now)` reads every table of the account in one repeatable-read snapshot; `Own(accountID)` or … |
| `cmd/accounts/` (spec 070) | `go run ./cmd/accounts reconcile-deleted [--apply] [--max N]` (needs `DATABASE_URL` and `CLERK_SECRET_KEY`): **after restoring a backup**, finds the accounts whose Clerk … |
| `internal/objectstore/` (spec 084) | The **S3/R2 client**, extracted from `internal/backup` and shared with the photos: `Store` (`Put(ctx, key, r, size)` — size `-1` streams —, `Get`, `Stat`, `List`, … |
| `internal/photos/` (spec 084) | **The photos kept encrypted in a bucket.** `crypt.go` (`Seal`/`Open` with age, `ParseIdentities`), `service.go` (`Service.Save` encrypts and uploads under `p/<uuid v4>` … |
| `cmd/photos/` (spec 084) | `go run ./cmd/photos migrate [--apply] [--batch N] [--account ID]`, `rekey [--apply] [--account ID]` and `keygen`. |
| `internal/docs/` | **Generated** OpenAPI/Swagger docs (`docs.go`, `swagger.json`, `swagger.yaml`) — do not hand-edit, see "API docs (Swagger)" below |
| `internal/migrate/` (spec 091) | **The schema migrator.** The API applies its own migrations when it starts. |
| `cmd/migrate/` (spec 091) | `go run ./cmd/migrate status` (read-only: one line per migration, what the next start would do, exit 1 on an incomplete baseline or a changed checksum) and `apply …` |
| `migrations/*.sql` | Schema, applied by `internal/migrate` when the API starts (spec 091; **never by hand** — see «Writing a migration» below) — `0001` catalog tables + México seed, `0002` … |

Consultation rules that are easy to break (dose status, ending and extending a treatment, record-only, free-plan checks, history search, symptoms) are in `backend/MAP.md`, «Consultation rules» — read them before touching `internal/consultation`.

## Writing a migration (specs/091)

- A new migration is `backend/migrations/NNNN_name.sql` (the next number, lowercase name with underscores). **It has no `BEGIN;` nor `COMMIT;`**: the applier already runs each file in one transaction together with its registry row. The CI job «Migraciones» (`scripts/check-migrations.sh`) checks the name, the numbering and this.
- **Never edit, rename or delete a migration once it is published** (merged to `develop`): its checksum is in the registry of every environment and the API refuses to start on a changed one (`ErrChecksumMismatch`). A mistake is fixed with a **new** migration.
- **Add before you remove**: the previous version of the API serves for a few minutes against the new schema while Railway replaces it, so a migration only adds (tables, nullable or defaulted columns, indexes). Dropping or renaming a column takes two deploys: first an API that no longer uses it, then the migration that drops it.
- A migration that must not run by itself (a huge `UPDATE`, an index to build in a quiet window) has the exact first line `-- peditrack:manual`; the API stops its start before it until the owner runs `go run ./cmd/migrate apply --include-manual`.
- **Never add an object of a new migration to `baselineObjects`** (`baseline.go`): that list only describes what DEV already had when the applier was introduced.
- `cmd/photos` (`migrate`, `rekey`) and `cmd/accounts` (`reconcile-deleted`) call `migrate.RequireCurrent` first and refuse to run on a database that lacks a migration; any new maintenance command that writes tables should do the same. `cmd/backup` does not (it restores into an empty database).
- The test database of `go test` still needs its schema: run `go run ./cmd/migrate apply` against `DATABASE_URL` (it is idempotent) instead of `psql -f`.

## Known cross-cutting rules to keep in sync when touching name/account fields

- Name format rule (letters incl. accents/ñ, spaces, hyphens, apostrophes, max 100 chars) is owned by the **application layer only** — `internal/account/service.go`'s `namePattern` (Go `\p{L}`) and `frontend/src/features/account-signup/types.ts`'s `NAME_PATTERN` (JS `\p{L}`), which agree since both use the full Unicode "letter" category. The DB CHECK constraint (`migrations/0004_add_name_constraints.sql`) deliberately enforces **length only** — an earlier version also checked character set with an explicit Latin-1 range, which silently diverged from `\p{L}` and rejected valid non-Latin names as an opaque 500; don't reintroduce a character-class regex there.
- Child limit by plan (spec 029): `service.go`'s `ChildLimit(plan)` — `free` = `freePlanChildLimit` (1, also what `CreateAccount` checks: a new account is always free), `paid` = `paidPlanChildLimit` (10; a ceiling, not "unlimited"), anything else = free. `AddChildIfUnderLimit` reads the plan under its row lock and applies `ChildLimit` itself (no `limit` parameter). The frontend has its own `FREE_PLAN_CHILD_LIMIT` in `features/home/plan.ts` and only looks at `account.plan === 'free'` — update both if the free limit changes. **Since spec 045 a plan can also come from a Mercado Pago subscription** (`accounts.plan_source = 'subscription'`, written only by `payments.Repository.Recompute`); a plan given **by hand** stays `plan_source = 'manual'` and no notice touches it. To give someone the paid plan by hand, in the database `UPDATE accounts SET plan = 'paid' WHERE lower(email) = lower('…');` (`'free'` takes it back; children already created stay). A paid account that reaches 10 gets the same 422 `freemium_child_limit_exceeded` (its `limit` says 10), which the app still words as the free plan's pop-up.
- `CreateAccount` checks the freemium limit **before** field-level validation, so a request with 2+ children always gets `422 freemium_child_limit_exceeded` rather than a `400` about some unrelated field on the extra child.
- **Deleting accounts (specs/070) — two rules for every new table and route.** (1) **A new table with a key to `accounts` or `children` (or to a table that has one) must get its step in `purgeSteps` in `internal/accountdeletion/purge.go`**, in leaf-to-root order; `TestPurge_KnowsEveryTable` fails if the schema has a table that hangs from an account and `Purge` doesn't know it. A column that points at who marked or created something on someone else's child must be **nullable** (the purge leaves it NULL; see migration `0037`), and the data export (`internal/dataexport/collect.go`) should list the table too. (2) **A new route that must keep working for an account scheduled for deletion is added to `AllowedWhilePending`** (`internal/accountdeletion/middleware.go`, key `"METHOD /chi/pattern"`); every other route answers 409 `account_deletion_pending` for it, and `server/deletion_router_test.go` fails if the list names a route that does not exist. Anything derived from "the account is paused" uses `internal/deletionstate`, never its own SQL.
- **Acceptance pending (specs/111).** A route with a session that must keep working for an account that has not accepted the documents in force is added to `legal.AllowedWhilePending` (`internal/legal/middleware.go`, key `"METHOD /chi/pattern"`); every other one answers 409 `legal_acceptance_pending`. Register it inside the session group (after the guard): `server/legal_router_test.go` walks every route and fails for one outside it, or for a listed route that does not exist. A public route is also listed there and in `childdevice_router_test.go`. Tests that go through `server.NewRouter` with `Legal` need the account's acceptance (`world.acceptDocuments`).
- **Locking the account row.** `FOR NO KEY UPDATE`, never `FOR UPDATE` unless the transaction deletes the account: any insert or update that names an account asks `FOR KEY SHARE` of it (the foreign key), and `FOR UPDATE` deadlocks with that (40P01). The order is account first, then everything else. Guarded by `internal/lockorder`. The `FOR UPDATE` left in `payments`, `cabinet`, `documents`, `account/repository.go` and `consultation.SetSharing` wait for no row that such a write holds; a new one must not be added.

## Sharing with the family (specs/032-compartir-con-familia)

- **Routes** (all in `internal/server/router.go`, all behind `RequireSession`): `GET /family`, `POST /family/invitations`, `POST /family/invitations/{id}/resend|cancel`, `POST /family/invitations/preview|accept|decline` (token in the body), `POST /family/members/{id}/remove`, `POST /family/leave`. They name no child/consultation, so there is no `RequireAccess` in front: the service reads the session's family and level itself. Every route that **does** name a child, consultation or owner account is guarded by a level: `seesChild`/`seesConsultation` (`Mark`: read and mark), `fullChild`/`fullConsultation`/`fullAccount` (`Full`: create consultations, end/extend treatments, add children — `POST /accounts/{accountId}/children` takes the **owner's** account id, so a Tutor adds to the family and the plan and the child limit are the owner's). `router_test.go` walks every route for the owner, a Tutor, a Caregiver, a Child-role member, a removed person, a Tutor of a lapsed family and a stranger — **a new route needs its level and a row there**.
- **`GET /accounts/me`** now also lists the children shared with the person (a Tutor/Caregiver: every child of the family; a Child-role member: only theirs), after their own, each with `accountId` (the owner), `role` (`owner` for their own), `plan` (**the family's**) and `readOnly`; and a `family` section (`role`, `ownerAccountId`, `ownerName`, `plan`, `readOnly`) when the person is a member. Own children keep working exactly as before.
- **Doses with an author.** `doses.taken_by_account_id` + `taken_at` (CHECK: both null unless `taken`). `UpdateDoseStatus(…, actor)`: the **first mark wins** (`UPDATE … AND NOT taken`, then the dose as it was); unmarking is allowed to the author or to a `Full` actor, otherwise `ErrDoseForbidden` → 403; a mark from before the feature (no author) is only taken back by a `Full`. Dose JSON has `takenBy {name, at, mine}` (`name` = first name, **never the e-mail**; `mine` = the session's account marked it).
- **Reminders per person** (`reminder.ClaimDueDoses`): one statement claims **(dose, person) pairs** — each account with at least `Mark` access to the child (owner, active Tutor/Caregiver, the Child-role member of that child) that has an active device activated before the dose — with `INSERT INTO dose_reminders … ON CONFLICT DO NOTHING RETURNING` (the primary key is what makes one reminder per dose and person at most, across restarts and instances) and keeps stamping `doses.reminder_sent_at` for compatibility. A taken dose is never a candidate, so nobody is reminded of what another person already marked; a person who left or was removed is no longer a recipient from the next tick on, with their devices untouched. `DueDose.AccountID`/`Detail` are the **recipient's**; `Tick` sends to that person's devices with their own detail/generic choice. «Tomada» marks as the account of the **device** that received it and only while that account still has access (`MarkTakenByAction`).
- **A lapsed family is read-only, not blocked:** the owner not being `paid` caps invited people at `Mark` (they see everything, mark and unmark their own, add nothing); inviting and accepting answer 422 `freemium_consultation_limit_exceeded` with `reason: "family"`. Nothing is hidden or deleted; the role comes back by itself when the owner is `paid` again.
- **Free** accounts can't invite (422 `family`), but can be a member of a paid family. The disclaimer version was bumped (`2026-10-06`) with the new text: sharing means another person sees the minor's medical data.

## Automatic error logging (specs/002-registro-log-errores)

**Every new handler package (any new feature/endpoint) MUST take a `*httpx.Responder` in its constructor and write ALL its JSON responses through it** — same pattern as `account.NewHandler`/`catalog.NewHandler`. This is not optional or feature-specific: it's how every backend response in this codebase gets written, and it's what makes error logging automatic for free. There is no other supported way to write a JSON response here (the old package-level `httpx.WriteJSON`/`WriteJSONError` functions were deleted specifically so this can't be bypassed).

Every handler constructor now takes a `*httpx.Responder` (built once in `cmd/api/main.go` via `httpx.NewResponder(errorlog.NewRepository(pool))`) instead of calling package-level `httpx` functions. Any response written through `Responder.WriteJSON`/`WriteJSONError` with a 4xx/5xx status is automatically logged to `error_logs` — no handler code has to opt in per call site. Key points if you touch this:

- **Never call the old `httpx.WriteJSON`/`httpx.WriteJSONError` package functions** — they don't exist anymore; use `h.responder.WriteJSON(ctx, w, status, body, accountID)` (pass `accountID` as `nil` when no account is known yet, e.g. before signup succeeds).
- File/line are captured automatically via `runtime.Caller` inside `Responder.record` — don't add a `file`/`line` parameter to handler call sites, and don't add another layer of indirection between a handler and `Responder` without checking the `skip` offset in `internal/httpx/json.go` still resolves correctly.
- **A UUID taken from the route (bugfix/108)**: parse it with `id, ok := h.responder.RouteUUID(w, r, "childId", notFoundBody, accountID); if !ok { return }` — never `uuid.Parse(chi.URLParam(...))` plus your own 404. A malformed id answers 404 with the body you pass (each endpoint keeps its own; use `httpx.ErrorBody(code, message)` for the `{error, message}` envelope) and `error_logs` gets the line of the handler that called `RouteUUID`, because `RouteUUID` calls `record` directly. Call it from each handler, not from a package helper of your own, or every endpoint behind that helper shares one line. Only the pass-through middlewares (`authmw`, `childdevice/middleware.go`) still parse the route themselves.
- The actual DB write happens in a detached background goroutine with its own timeout — a slow/down `error_logs` insert must never delay or break the HTTP response already sent (verified by `TestResponder_WriteJSONError_RecorderFailureDoesNotAffectResponse` and the latency test in `internal/httpx/json_test.go`).
- The log NEVER stores the user's email — only `account_id` (nullable UUID). Don't add an email field to `errorlog.Entry`.
- Reading it and purging it by age is spec 021 (`internal/ops`, `internal/retention`); no edit or export. The weekly e-mail digest of the log is spec 039 (`internal/errordigest`).
- **Exception (specs/037): `Responder.WriteJSONErrorUnlogged`** writes the error but does not log it. Only for what anyone can provoke without a session or a valid token: the 401 of `authmw` and the 403 `invalid_action_token` of `POST /reminders/actions/taken` — a script could otherwise fill `error_logs` and bury the real errors. Everything else still goes through `WriteJSONError`/`WriteJSON`.
- **`client:` rows (spec 072)**: what the browser reports (`POST /client-errors`, `internal/clienterror`) lands in `error_logs` with `endpoint = client:<route pattern>`, `file = frontend`, no HTTP status and no account. The weekly digest has its own section «ERRORES EN LOS TELÉFONOS Y NAVEGADORES» (`errordigest.Digest.Clients`; «Peticiones» leaves out `job:` and `client:` through `errorlog.Filter.ExcludeEndpointPrefixes`). Rejections of that route (400/413/429) are never logged.
- Background processes (no request) report through `internal/jobreport`, not `httpx` (specs/018). The backup process (`internal/backup`, spec 069) writes its own rows synchronously instead, because it ends right after a failure.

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
