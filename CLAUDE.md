# PediTrack — Project Map

Pediatric health-record app for parents in Mexico. Built with Spec-Kit (Spec-Driven Development). Backend Go + PostgreSQL, frontend React PWA. See `backend/CLAUDE.md` and `frontend/CLAUDE.md` for module-level maps of each side.

## Where things live

| Area | Path |
|---|---|
| Governance / principles / stack / test policy | `.specify/memory/constitution.md` |
| Feature specs (spec.md, plan.md, tasks.md, data-model.md, contracts/) | `specs/<NNN-feature-name>/` |
| Backend service | `backend/` — see `backend/CLAUDE.md` |
| Frontend PWA | `frontend/` — see `frontend/CLAUDE.md` |
| Dev server launch config (used by the Browser preview tool) | `.claude/launch.json` |
| CI (coverage + E2E gates) | `.github/workflows/ci.yml` |
| API docs (Swagger UI, generated from Go doc comments) | `http://localhost:8080/swagger/index.html` when the backend is running — see `backend/CLAUDE.md` |
| Implemented features: one entry per spec (what it does, where it lives, owner's pending steps) | `FEATURES.md` |
| Backlog: **only what is pending**; read one section, never the whole file | `BACKLOG.md` (done items with their text: `BACKLOG-ARCHIVO.md`) |
| DEV environment guide (deployed: `https://dev.pedi-track.com` + `https://api-dev.pedi-track.com` — Railway backend + Postgres, Cloudflare Pages frontend, DNS at **Cloudflare** since 2026-10-11 —the domain is still registered and renewed at HostGator—, domain mail by Cloudflare Email Routing, branch `develop`) | `DEPLOY.md`; backend image: `backend/Dockerfile` + `backend/railway.json` |
| Guide for the people who test the DEV environment (install on iPhone/Android, what to try, a message to send) | `PROBAR.md` |
| Database backups: owner's activation steps, how to restore, keys (spec 069; **not active yet**) | `RESPALDOS.md` |
| Launch checklist: every step from DEV to production, in order, with checkboxes (decisions, accounts and keys, Railway, backups and photos, app, site, Clerk, Mercado Pago, DNS, legal, launch day) | `LANZAMIENTO.md` |
| Public marketing site (`pedi-track.com`: home, features, plans, privacy, FAQ, install, blog, legal; static HTML, spec 080) | `site/` — see `site/CLAUDE.md`; owner's launch steps in `DEPLOY.md`, «Sitio público y producción» |

## Current features

The full list of implemented specs is in **`FEATURES.md`** (130 KB: never read it whole). **Read the entry of the spec you are touching before changing it** (`grep -n "specs/0NN" FEATURES.md`). Rules from past specs that apply everywhere:

- **Principio I**: the app records, never interprets health data (no diagnosis, thresholds, alert colors or advice); wording tests guard it.
- **Every new screen follows `specs/005-identidad-visual-front-end/design-tokens.md`**; web and phone designs are separate (`useIsDesktop`, ≥ 900 px = web).
- **Every new endpoint that names an account/child/consultation is registered in `internal/server` with its access guard** (`internal/access`: `None < Mark < Full`).
- **Health texts travel only in request bodies**, never in URLs, `error_logs` or emails.
- **The server decides the plan** (422 `freemium_consultation_limit_exceeded` with a `reason`); the free plan always keeps seeing what it recorded.
- **Offline (spec 067)**: only allow-listed roots in `PERSISTED_ROOTS`, never photos; writes are rejected without connection.
- **Photos and document files are age-encrypted in R2 (specs 084, 103)**; backups and key rotation in `RESPALDOS.md`.

## Conventions (full detail in the constitution)

- **Agents (owner's standing instruction; no need to ask each session)**:

  | Agent | Model | When |
  |---|---|---|
  | `Explore` | Haiku | Read or search the project, and map files/lines before a large task |
  | `implementar` | Sonnet | Write or change code and tests |
  | `revisar` | Sonnet | Once per PR with code, before the push: correctness and project rules (CodeRabbit no longer reviews) |
  | `seguridad` | Opus | Once per **high-risk** PR, and for any change to uploads, public routes, sessions or limits: intrusion, abuse, denial of service, cost |

  Small things a couple of tool calls settle stay in the main session. `revisar` and `seguridad` only read: their findings go to the running `implementar` in **one** round. Check what `implementar` reports (diff and tests) before telling the owner it's done. **Every report to the owner ends with a line saying which agent and model did each part** («Hecho por: `Explore` (Haiku) la búsqueda; `implementar` (Sonnet) el código; …»).


- **Token budget (owner's decision, 2026-12-08)**: **one session per spec** (the track lives in the repo), and a new one when a session has been summarized. Before a large `implementar` task, `Explore` maps the files/functions/lines and the map goes in the brief. **Reuse the running `implementar` with `SendMessage`** instead of spawning a new one. **One push per round of fixes.** Short tool output (targeted tests while working, full suite once at the end, `tail`/`grep` on logs). Small bugfixes go together in one `bugfix/…` branch and PR.
- **ub-mode when implementing a spec (owner's standing instruction, 2026-11-28)**: every SDD implement step follows `.claude/skills/ub-mode/SKILL.md` (Uncle Bob's reduced principles: make it work with TDD, make it right, keep a log), with its tools `crapper` (CRAP < 10 per function), `dryer` (duplicates ≥ 0.8) and `mutator` (mutation testing), installed outside the repo in `C:\Users\spink\tools\ub\.venv\Scripts\` and run from the repo root (they write `.metrics/` and `target/`, both git-ignored). **`mutator` runs once, at the end of each spec, scoped to the spec's new files** (owner's decision, 2026-12-07: run per phase it took most of the time and broke on OneDrive); `crapper` and `dryer` still run every phase. **Small ordered commits and a push of the feature branch as the work goes** (no need to ask each time); the main line is `develop` through a PR, never a direct push.
- **Migrations (spec 091)**: the API applies its own when it starts; there is **no manual step**. `backend/migrations/NNNN_name.sql`, **no `BEGIN;`/`COMMIT;`**, **never edited once published**, **additive**. Details in `backend/CLAUDE.md` («Writing a migration») and `DEPLOY.md`.
- **Code language**: all code, identifiers, DB schema/columns in English. Docs (specs, plans, constitution, commit prose) in Spanish.
- **Git**: `feature/NNN-slug` / `bugfix/NNN-slug` branches off `develop`, PR back to `develop`. `master` only updated on deploy.
- **Testing**: >90% unit coverage (Go + React) is required per Principio VI; Playwright E2E required for critical flows. Run before every push:
  - Backend: `cd backend && go test ./... -cover` (needs `DATABASE_URL` env pointing at a local Postgres)
  - Frontend unit: `cd frontend && npx vitest run --coverage`
  - Frontend E2E: **`scripts/e2e-local.sh`** (bugfix/068) — runs the suite **as CI does**: **a database of its own made new on every run** (`peditrack_e2e` on the server of `backend/.env.local`, every migration applied; the development database is never touched), the API with `MAIL_DRIVER=discard`/`PAYMENTS_DRIVER=fake`, the frontend **built** (`vite preview`, `VITE_PAYMENTS_FAKE=true`), Chromium, Mexico City's time; stops what it started. Pass specs to run only those (`scripts/e2e-local.sh e2e/inicio.spec.ts`), `E2E_PROJECT=webkit` for another browser. **A new or changed E2E is run with it before pushing — never tried for the first time in CI.** (`npx playwright test` with the dev server still works for quick iterations, but it is not what CI runs: no precache, no fake payments.)
- **CI**: `.github/workflows/ci.yml` runs the backend coverage gate, frontend coverage gate, and Playwright E2E gate on every PR/push to `develop`/`master`. `cmd/api` (Go entrypoint wiring) is excluded from the backend coverage gate — permanently (owner's decision, 2026-12-08: no wiring test).
- **Web mocks are for web, phone mocks for phone — never mix them.** Each screen has a phone design and a web design (mocks 01–05 vs 11–15 and the board). Render exactly one per viewport with `useIsDesktop` (`frontend/src/shared/ui/`), and test both (E2E runs every flow at 390 px and 1280 px).
- **When the user gives a mock, build exactly that mock** (structure, sections, order, texts, colors, sizes) — not an interpretation, and not a substitute made from whatever data already exists. Before saying it's done: (1) measure the mock (its scale, frame width, sizes and positions — e.g. sample the image with PIL) and render the app at the mock's own width; (2) put mock and app side by side and check section by section, not just pixels of one element; (3) if the mock shows data the API doesn't have, build the data (endpoint, spec) instead of swapping in different content; (4) list every remaining deviation with its reason (e.g. a color that would break the 4.5:1 rule) and let the user decide. Ask only when genuinely blocked. The mock wins over `design-tokens.md` where they differ, except accessibility minimums, which must be flagged rather than silently broken.
- **When you add a new module/feature**: add its entry to `FEATURES.md`, its detail to `backend/MAP.md`/`frontend/MAP.md`, and **one line** to the `CLAUDE.md` of that side. The `CLAUDE.md` files load on every turn: no detail, history or test names there.
- **Every new backend endpoint MUST write its responses through `*httpx.Responder`** (see backend/CLAUDE.md's "Automatic error logging") so it's automatically captured in `error_logs` — not optional, and there's no other supported way to write a JSON response in this backend.
- **When a conversation decides something is future work**: add it to `BACKLOG.md`, not only to a spec's Supuestos or memory. **When a backlog item is done**, move it with its text to `BACKLOG-ARCHIVO.md` in the same PR and leave one line for whatever is still missing.
