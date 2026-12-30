# Frontend Map — React PWA

Vite + React 19 + TypeScript. Auth: Clerk (`@clerk/react`). Forms: React Hook Form. Server state: TanStack Query. Styling: Tailwind CSS v4. Tests: Vitest + Testing Library (unit), Playwright (E2E).

## Layout

One line per folder; **the full description of every file and of each feature folder is in `frontend/MAP.md`** — read the section of the feature you touch (`grep -n "features/<name>" frontend/MAP.md`).

| Path | What's there |
|---|---|
| `src/App.tsx` | Router + QueryClientProvider (+ `useClearCacheOnUserChange`) — public: `/signup` → `AccountSignupPage`, `/login` → `LoginPage`, `/recuperar-contrasena` → … |
| `src/features/account-signup/` | The account + first child signup feature, and the plan-limit pop-up (see below) |
| `src/features/home/` | The home page: children listing, "Agregar hijo" dialogs, the desktop sidebar, the `account_id`-in-`localStorage` session (see below) |
| `src/features/family/` | **Familia** (spec 032) — see the section below |
| `src/features/reminders/` | Dose reminders by Web Push (spec 011) — see below |
| `src/features/doseNotice/` (spec 085) | The screen of a tapped dose reminder: public route `/toma#<id>` (outside `RequireSession`, like `/hijo/hoy`; serves the parents' phone, the child's phone and a computer). |
| `src/features/asNeeded/` (spec 095) | **«En caso de» medications** (no mock: visual system). |
| `src/features/pdfExport/` | **Exportar el historial a PDF** (spec 050). |
| `src/features/firstUse/`, `src/shared/install/` (spec 071) | **Primer uso guiado** (Claude Design `specs/071-primer-uso-guiado/referencia/Primer uso guiado PediTrack.dc.html`, estados A0 y A–G; desviaciones en … |
| `src/sw.ts` | The service worker (compiled by `vite-plugin-pwa`, `injectManifest`, no precache, registered by the plugin's `registerSW.js`): only wires `push`/`notificationclick` to … |
| `src/features/consultations/` | Child detail page, "Nueva consulta" page (with client-side OCR), consultation detail, dose marking (see below) |
| `src/shared/catalog/` | Catalog fetch hooks shared across features: `useCountries`, `useStates`, and `useSymptoms` (spec 012, `SYMPTOMS_QUERY_KEY`, 10-min `staleTime` so a symptom added or … |
| `src/shared/ui/` | Presentational pieces used by more than one feature: `DayRow`/`DayIcon` (spec 055: the icon + title + value row of the home's cards and the child's phone), … |
| `src/shared/pullToRefresh/`, `src/shared/appVersion/` | Spec 017, both mounted once in `features/home/AppShell.tsx`. |
| `src/shared/offline/` (spec 067) | **The installed phone opens without a signal, read only.** `device.ts` (`isInstalledPhone`: standalone AND a phone's agent — **the only place that keeps data**; a … |
| `src/shared/clientErrors/` (spec 072) | **The phone tells the server when something breaks** (`POST /client-errors`, a row `client:<route>` in `error_logs`). |
| `src/shared/errorScreen/` (spec 072) | **The error screen** (Claude Design `specs/072-monitoreo-errores-frontend/referencia/Pantalla de error PediTrack.dc.html`, states A–F; contract in … |
| `src/shared/theme/` (spec 107) | **Dark mode, chosen per device.** `themePreference.ts` (`light`/`dark`/`system`, key `peditrack.theme`, `setPreference`), `useTheme.ts` (the hook + `ThemeSync`, mounted once in `main.tsx`; same-tab sync by the `peditrack:theme-choice` event, other tabs by `storage`), `contrast.ts` + `readCssTokens.ts` (WCAG ratio and the CSS reader for tests) and `darkPalette.test.ts` (every text/fill pair ≥ 4.5:1, borders ≥ 3:1). `public/theme-boot.js` is external and synchronous in `<head>` before `boot-guard.js`: it sets `<html data-theme>` before the first paint (CSP `script-src 'self'`). The card is `features/account/AppearanceCard.tsx`. |
| `src/shared/marks/` (spec 066) | **Every mark of a dose shows at once.** `pendingMarks.ts` (in memory, never `localStorage`: dose id → the last tap), `applyPendingMarks.ts` (pure: any data with doses → … |
| `e2e/*.spec.ts`, `e2e/helpers.ts`, `e2e/clerkApi.ts`, `e2e/global.setup.ts` | Playwright E2E against the **real Clerk development instance** (see "E2E con Clerk"). |
| `vite.config.ts` | Includes the Tailwind v4 Vite plugin — don't remove it, the whole UI silently loses styling if it's dropped. |
| `vitest.config.ts` | Coverage thresholds (>90%), `coverage.all: true` so untested files count |

## Feature folders

Each one has its own section in **`frontend/MAP.md`** (components, hooks, rules, tests). Read it before changing that feature.

- `src/features/account-signup/` — signup and plan-limit pop-up
- `src/features/auth/` — session, login, password recovery
- `src/features/home/` — home page, sidebar, add-child
- `src/features/family/` — compartir con la familia (spec 032)
- `src/features/supplements/` — suplementos y actividades (specs 033 y 035)
- `src/features/appointments/` — próxima cita (spec 033, parte 2)
- `src/features/vaccinations/` — cartilla de vacunación (spec 046)
- `src/features/doctors/` — directorio de doctores de la familia (spec 099)
- `src/features/medicineCabinet/` — botiquín de la casa (spec 062); señalar el dato en la foto de la caja, sin llenado automático (spec 113, `boxReader/`)
- `src/features/childProfile/` — editar los datos del hijo (spec 064)
- `src/features/growth/` — curvas de crecimiento (specs 063 y 065)
- `src/features/illnessLog/` — bitácora de temperatura y síntomas (spec 082)
- `src/features/family/merge/` — unir y ocultar hijos (spec 074)
- `src/features/childRecord/` — ficha del hijo (spec 073)
- `src/features/plans/` — planes y plan completo (spec 034)
- `src/features/childDevice/` — el teléfono del hijo (spec 047)
- `src/features/account/` — Mi cuenta, descargar y eliminar (spec 070)
- `src/features/reminders/` — dose reminders (spec 011)
- `src/features/consultations/` — child detail, consultations, doses
- `src/features/documents/` — documentos y estudios (spec 103)
- `src/features/legal/` — Términos, Aviso de privacidad y su aceptación (spec 111); `/terminos` y `/aviso-de-privacidad` son públicas; `AcceptanceGate` (en `App.tsx`) pide aceptar encima de las pantallas sin desmontarlas
- `src/features/doctorLink/` — liga de solo lectura para el médico (spec 105); `/medico#<token>` es pública, fuera de `RequireSession` y de `PERSISTED_ROOTS`

## Web y móvil: dos diseños, nunca mezclados

Cada pantalla tiene un mock móvil y un mock web (`specs/007-homologar-pantallas-a-mocks/spec.md` tiene la tabla).
**No se mezclan**: cada componente de pantalla llama `useIsDesktop()` (≥ 900 px) y devuelve **uno** de los dos
árboles; nada de clases `lg:` que intenten servir a los dos. En pruebas unitarias jsdom no tiene `matchMedia`, así
que por defecto se renderiza el móvil; para el web se stubea `matchMedia` (`stubMatchMedia(true)`, ver
`AppShell.test.tsx`). En E2E se usa `designs` de `e2e/helpers.ts`.

## Sistema visual

La marca se dibuja con `Logo` (cápsula con cara) y `Wordmark` (el nombre como trazo, nunca escrito con la letra de la página) de `src/shared/ui/`, ambos desde `logoShape.ts`: ese archivo es idéntico al de `site/src/ui/` (se cambian los dos) y los iconos se rehacen con `npm run brand` en `site/`. Detalle en `MAP.md`, «src/shared/ui/».

Tokens de color y tipografía viven en el bloque `@theme` de `src/index.css`; la referencia de uso es
`specs/005-identidad-visual-front-end/design-tokens.md`. Reglas que rompen el diseño si se ignoran:

- Un solo botón sólido (`--color-confirmed`) por pantalla; las acciones secundarias van con contorno
  `--color-action`.
- **Lo elegido va en `--color-action` con texto blanco** (spec 078): segmentados, chips y pastillas con `selectedFill`; tarjetas de opción con borde y punto `selectedCard`/`selectedDotRing`/`selectedDot` (todos en `shared/ui/selection.ts`), siempre con una segunda señal (palomita, punto o relleno). La tinta queda para texto, bandas y botones de confirmación; `shared/ui/noInkSelection.test.ts` lo vigila.
- **Todo color pasa por un token** (spec 107): nunca `dark:`, nunca hex ni clases de la paleta de Tailwind (`slate-500`, `red-700`…); el tema oscuro redefine los tokens en `:root[data-theme='dark']` (solo `@media screen`). `shared/ui/noColorLiterals.test.ts` lo vigila.
- **El texto sobre un relleno usa su token `on-*`** (`on-action`, `on-action-soft`, `on-med`, `on-error`, `on-bright`, `on-band`, `on-band-soft`) y cada token tiene un solo oficio: relleno o texto, no los dos (`label` para texto secundario, `band` para franjas). Los pares se miden en `darkPalette.test.ts`.
- Texto blanco solo sobre `--color-ink`, `--color-action` y `--color-confirmed`. Sobre `--color-bright`
  y `--color-pending` va tinta oscura.
- Ámbar (`--color-pending`) significa "el padre no lo ha marcado", nunca una advertencia médica
  (Principio I). No hay rojo de alerta médica; `red-700` solo para errores de formulario y "Quitar".
- El mock manda sobre `design-tokens.md`, salvo el mínimo de accesibilidad 4.5:1 (las desviaciones están en la
  spec 007). Las **medidas** de los mocks se copian con clases arbitrarias (`rounded-[14px]`); los **colores** son siempre tokens de `@theme` (`text-bright-soft`, `text-body`…): `shared/ui/noColorLiterals.test.ts` falla con un `text-[#…]`, así que si un mock trae un color nuevo se agrega a `index.css` con nombre y a `design-tokens.md`, no se escribe en la clase.
- Un área táctil de 44 px sobre un elemento que el mock dibuja más chico se resuelve con `min-h-11` y margen
  negativo (`-my-3`, `-my-[5px]`), para que la posición visual sea la del mock.
- El logo solo va en header, pantalla de registro, barra lateral e icono/splash de la PWA.
- Las pantallas con sesión van dentro de `features/home/AppShell.tsx`: desde 1024 px (`lg`, como los mocks web 13/14/15) agrega `ChildrenSidebar`
  (280 px: hijos, "+ Agregar hijo", tutor y plan); en móvil y entre 900 y 1023 px no hay barra (el mock apila la página en una columna, con `px-6 py-8` en vez de `px-12 py-11`). Se **renderiza condicionalmente**, no se
  oculta con CSS, así nunca hay dos copias de la lista de hijos en el árbol de accesibilidad. Toda pantalla nueva con
  sesión debe envolverse en `AppShell`. **La pantalla ocupa siempre el mismo lugar en el árbol** (solo la barra aparece o desaparece): la cuenta llega después de montar la pantalla, y si su llegada cambiara el padre, React la remontaría y borraría lo ya escrito o la foto ya elegida (pasaba en "Nueva consulta"; hay prueba en `AppShell.test.tsx`). Desde la spec 056 ninguna pantalla tiene banda oscura: el encabezado es `PageHeader` en ambos diseños.
- En E2E web la barra lateral repite el nombre del hijo y "Agregar hijo": acotar selectores a `page.getByRole('main')`
  o `page.locator('aside')`.
- **Todo overlay va con `createPortal(…, document.body)`** (`AddChildModal`, `FreemiumLimitModal`): la barra es
  `sticky`, crea su propio stacking context, y un modal dentro se pintaba *debajo* de las tarjetas. Los modales son
  diálogos reales: `role="dialog"`, `aria-modal`, Escape, el foco entra y vuelve al botón que los abrió, Tab no sale.
- `MessagePage` (`shared/ui/`) es la pantalla de aviso con una salida: la usan `/planes` (marcador hasta que exista la
  pantalla de planes, BACKLOG) y las rutas desconocidas — nunca dejar una ruta en blanco.
- "Nueva consulta" es una **página**, no un modal. Salir (`← Cancelar`) pasa por `onLeaveClick` (`useDiscardGuard`, spec 066): si hay algo escrito o
  una foto, pide confirmación con el diálogo de la app; al guardar, `navigate(..., { replace: true })` para que "atrás"
  desde la consulta caiga en el hijo y no en un formulario ya enviado. Un botón de alternancia (chip de toma) lleva
  nombre accesible fijo y el estado en `aria-pressed`; marcada, el nombre suma el texto visible sin la palomita (`markedName` + `MarkedText`, `shared/marks/`: «Marcar Amoxicilina de las 08:00, 12:07», WCAG 2.5.3).
- El visor de la receta (`ConsultationDetailPage`) es un modal dentro de la app: no enlazar la foto como URL `data:`
  con `target="_blank"` — los navegadores bloquean esa navegación y la pestaña sale en blanco.

## Fotos en el bucket (spec 084)

Las pantallas **no cambian**: la foto sigue viajando y llegando en base64 por las mismas rutas. Solo hay dos avisos nuevos, con las palabras de `src/shared/photoStorage.ts` (`PHOTO_STORAGE_TEXT`, `PHOTO_STORAGE_ERROR`): **«No se pudo guardar. Intenta de nuevo.»** cuando el API responde `503 photo_storage_unavailable` al guardar (la consulta al crear y al editar, la foto de la cartilla y el botiquín; un `Notice` neutral —nunca rojo— y **sin perder lo escrito ni la foto elegida**; el kind de cada error es `photo_storage_unavailable` en consultas y `photo_storage` en cartilla y botiquín) y **«No se pudo cargar la foto.»** en lugar de la foto cuando el detalle de la consulta trae `photoUnavailable: true` (también en la ficha del botiquín si falla la foto). E2E `e2e/fotos-r2.spec.ts` (390 y 1280 px, Chromium y WebKit): el API de las E2E corre con `PHOTOS_DRIVER=memory` y la cabecera `X-Test-Photo-Storage: down` (puesta con `page.route` solo en esa prueba) «cae» el bucket para esa petición sin afectar a las pruebas que corren al lado.


## E2E con Clerk

Las pruebas E2E usan la instancia de **desarrollo** de Clerk de verdad (nada de mocks de auth):

- `global.setup.ts` (`globalSetup` de `playwright.config.ts`) llama `clerkSetup()` (token de pruebas de `@clerk/testing`) y, antes y después de la corrida, borra los usuarios de Clerk con el marcador `peditrack-e2e` de **más de 10 minutos** (restos de una corrida interrumpida); cada prueba borra los suyos al terminar (el `test` de `helpers.ts`). Un 404 al borrar cuenta como borrado. En CI la suite va en **cinco jobs a la vez** (`frontend-e2e`, matriz: Chromium en tres partes con `--shard`, Firefox y WebKit; cada uno con su API y su base, e instala solo su navegador), y el job «Frontend — Playwright E2E gate» solo dice si los cinco pasaron. Ya no hay cola para todo el repo: el grupo de `concurrency` es por rama y job, y un push nuevo a un PR cancela su corrida vieja. Ninguna corrida borra usuarios de otra: cada prueba borra los suyos y la limpieza solo quita los marcados de más de 10 minutos. Un spec lento conviene partirlo en varios `test` (el reparto es por prueba, `fullyParallel`). `clerkApi.ts` rechaza cualquier `CLERK_SECRET_KEY` que no sea `sk_test_`.
- Los correos salen de `uniqueEmail()` (`…peditrack-e2e…+clerk_test@example.com`): Clerk no manda correo real y acepta el código fijo `424242` (`finishEmailVerificationIfAsked` lo escribe si el formulario lo pide).
- Toda prueba que envía un formulario de Clerk desde la página llama `allowClerkOn(page)` (testing token: salta el CAPTCHA del registro). `signUp(page)` usa el formulario real; `seedChild(page)` / `seedAccount(page, children)` crean el usuario por la API de Clerk, inician sesión con `clerk.signIn` (ticket, sin formulario) y crean cuenta/hijo/consulta por la API de PediTrack con el token de esa sesión (`sessionToken`, `apiPost`).
- Localmente las llaves se leen de `frontend/.env.local` (`VITE_CLERK_PUBLISHABLE_KEY`) y `backend/.env.local` (`CLERK_SECRET_KEY`); en CI vienen de los secretos `VITE_CLERK_PUBLISHABLE_KEY` y `CLERK_SECRET_KEY`.
- `autenticacion.spec.ts` cubre login/logout con contraseña, el mensaje único de credenciales inválidas y que una sesión recibe 403 en los datos de otra cuenta (401 sin sesión).
- Clerk limita las peticiones de la instancia de desarrollo (429 "Too Many Requests"), y ese límite lo comparten todas las corridas, locales y de CI. Toda llamada a su API (`clerkFetch`) y `signInAs` pasan por `retryWhileRateLimited` (`clerkApi.ts`): reintenta con espera creciente y solo por 429. En CI cada prueba tiene 60 s para dejar lugar a esas esperas.
- Los avisos `[Clerk Testing] FAPI request failed … Test ended` al final de una prueba son ruido inofensivo.
- **Las cuentas de las E2E son de pago por omisión** (spec 030): `seedAccount`/`seedChild` aceptan `plan` (`'paid'` por omisión) y lo ponen con `setAccountPlan` de `helpers.ts`, que escribe `accounts.plan` directo en la base del backend con `pg` (`DATABASE_URL`; en local, las credenciales de desarrollo de `backend/CLAUDE.md`) — no hay endpoint para cambiar un plan. Así las reglas del plan gratuito (un hijo, un tratamiento activo a la vez, sin «solo registro») no estorban a las pruebas de otra cosa; las de esas reglas piden `plan: 'free'` (`plan-gratuito-consultas.spec.ts`, `modal-plan-gratuito-*.spec.ts`). El registro por la interfaz sí crea cuentas gratuitas.
- **Los service workers van bloqueados en todas las E2E** (`serviceWorkers: 'block'` en `playwright.config.ts`): con el de la app (spec 011) controlando la página, en WebKit `page.route` deja de ver las peticiones a Clerk, el token de pruebas no llega y registro/login se quedan colgados (fallaban las 68 pruebas de WebKit en CI). `recordatorios.spec.ts` simula el registro del service worker junto con el permiso y la suscripción; no quitar el bloqueo para "probar el worker de verdad".

## Running tests

```bash
npx vitest run --coverage   # unit tests, >90% threshold gate
../scripts/e2e-local.sh     # E2E as CI runs them (a fresh `peditrack_e2e` database + API + built frontend + Chromium, started and stopped for you) — the one to run before a push
npx playwright test         # E2E against the dev server — needs the backend (`go run ./cmd/api`, with CLERK_SECRET_KEY) running, network access to Clerk; Playwright starts the frontend itself (the dev server locally; in CI — `CI` set — the production build with `vite preview`, with 3 workers, `E2E_WORKERS` changes them)
npx tsc --noEmit && npx eslint .   # type-check + lint
```
