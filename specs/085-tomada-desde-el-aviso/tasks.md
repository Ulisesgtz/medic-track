---
description: "Tareas de la spec 085: «Tomada» al tocar el aviso"
---

# Tareas: «Tomada» al tocar el aviso

**Entrada**: `specs/085-tomada-desde-el-aviso/` (spec.md, plan.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md)

**Pruebas**: obligatorias (constitución, Principio VI): unitarias > 90 % de lo tocado en Go y React y E2E del flujo a 390 y 1280 px
(Chromium y WebKit). Cada tarea de código lleva sus pruebas en el mismo cambio, primero en rojo (ub-mode).

**Organización**: por historia de usuario (US1–US3 de spec.md).

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- Rutas relativas a la raíz del repositorio

---

## Fase 1: Configuración

Sin migración ni dependencias nuevas.

- [X] T001 Agregar `DoseState` en `backend/internal/reminder/model.go`: `Status` (`pending`|`due`|`taken`|`unregistered`|`canceled`), `Kind` (`medication`|`supplement`|`activity`), `ScheduledAt`, `TakenBy *{Name, At}`, `Mine bool`, con su JSON (`status`, `kind`, `scheduledAt`, `takenBy`, `mine`) como `contracts/api.md`; nunca medicamento, hijo, consulta ni rutina.

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T002 Crear `DoseStateByAction(ctx, doseID, deviceID)` en `backend/internal/reminder/repository.go` (+ `repository_test.go`): resuelve la dosis igual que `MarkTakenByAction` (teléfono del hijo en `child_device.go`, dosis de consulta con nivel Mark, consulta propia, suplemento del hijo, rutina personal) y devuelve el estado derivado con el reloj del servidor (reglas de las specs 013 y 016: cancelada si el medicamento tiene `ended_at` anterior a la hora de la toma, sin registrar si ya llegó la siguiente), el nombre de pila del autor (cuenta o teléfono del hijo) y `mine` (autor = la cuenta o el teléfono del dispositivo). Sin acceso → `ErrActionForbidden` (el mismo que hoy da 403).
- [X] T003 Cambiar `MarkTakenByAction` en `backend/internal/reminder/repository.go` y `child_device.go` (+ pruebas): rechazar una toma **cancelada** con `ErrDoseNotMarkable` (una `unregistered` sí se marca); devolver el `DoseState` después de marcar (la primera marca gana; si ya estaba marcada por otra persona, su autor con `mine: false`).
- [X] T004 Exponer en `backend/internal/reminder/service.go` (+ `service_test.go`) `ActionStatus(ctx, token)` y el nuevo retorno de `MarkTaken…`, verificando el token con `VerifyActionToken` (24 h).

**Punto de control**: `go test ./internal/reminder/...` pasa.

---

## Fase 3: Historia 1 - Marcar la toma tocando el aviso (P1) 🎯 MVP

- [X] T005 [US1] En `backend/internal/reminder/handler.go` (+ `handler_test.go`): `ActionStatus` (`POST /reminders/actions/status`, cuerpo `{token}` con `MaxBytesReader` de 4 KiB, `200` con `DoseState`, `400 invalid_body`, `403 invalid_action_token` con `WriteJSONErrorUnlogged`); `ActionTaken` pasa de `204` a `200` con `DoseState` y agrega `409 dose_not_markable`. Todo por `*httpx.Responder`.
- [X] T006 [US1] Registrar `POST /reminders/actions/status` en `backend/internal/server/router.go` junto a `taken`, **con el limitador estricto** (+ prueba en `router_test.go`: pública, sin sesión, token inválido = 403 sin fila en `error_logs`).
- [X] T007 [P] [US1] Crear `frontend/src/features/doseNotice/doseNoticeText.ts` (+ prueba de redacción: sin «olvid», «tarde», «debes», «atrasad»): todos los textos de `contracts/ui.md` («Toma programada», «Actividad programada», «Tomada», «Realizado», «Ver detalle», «Marcada a las HH:MM», «Ya está marcada · por …, HH:MM», «Esta toma ya no está disponible.», «Este aviso ya venció.», «No encontramos este aviso.», «Revisando la toma…»).
- [X] T008 [P] [US1] Crear `frontend/src/features/doseNotice/noticeStore.ts` (+ prueba con un `CacheStorage` falso): `NOTICE_CACHE = 'peditrack-notice'`, `saveNotice(caches, payload, now)` → id aleatorio base64url de 16 bytes, borra las entradas de más de 24 h; `takeNotice(caches, id)` → lee el payload y **borra** la entrada; nada fuera del teléfono.
- [X] T009 [P] [US1] Crear `frontend/src/features/doseNotice/api.ts` (+ prueba): `fetchDoseState(token)` y `markFromNotice(token)` con `POST` al API (el token solo en el cuerpo), por el `fetch` instalado (así sin conexión lanza `OfflineError`).
- [X] T010 [US1] Agregar `openNotice(payload, deps)` en `frontend/src/features/reminders/notification.ts` (+ prueba con cachés y clientes falsos): si el aviso tiene `doseId` y `actionToken` → `saveNotice` y `focusOrOpen(clients, origin, '/toma#<id>')`; si no (citas, sin token) → `targetUrl(payload)` como hoy.
- [X] T011 [US1] Cambiar `frontend/src/sw.ts`: el toque al **cuerpo** llama `openNotice`; la acción «taken» sigue igual (FR-006).
- [X] T012 [US1] Crear `frontend/src/features/doseNotice/DoseNoticePage.tsx` (+ prueba): lee `#id` con `takeNotice`, pide `fetchDoseState`, y muestra la tabla de estados de `contracts/ui.md` en **dos diseños** con `useIsDesktop` (teléfono: tarjeta y `StickyActionBar` con el botón; web: tarjeta de 480 px centrada), `PageHeader` sin «←», foco inicial en el título, resultado en `role="status"`, «Tomada»/«Realizado» según `kind`, detalle (medicamento · hijo) solo si `kind === 'detailed'` en el payload. Al marcar con éxito invalida las consultas `consultation`, `overview`, `routines`, `routine` y `child-device` de TanStack. «Ver detalle» → `targetUrl(payload)`; «Ir al inicio»/«Abrir PediTrack» → `/`. Sistema visual (`design-tokens.md`), sin colores literales.
- [X] T013 [US1] Registrar la ruta pública `/toma` en `frontend/src/App.tsx` (fuera de `RequireSession`, como `/hijo/hoy`) con su prueba de rutas.

**Punto de control**: una toma sin marcar se marca desde `/toma#<id>` en los dos anchos.

---

## Fase 4: Historia 2 - La toma ya cambió (P1)

- [X] T014 [US2] Pruebas de `DoseNoticePage` para cada estado: ya marcada por mí (`mine`), por otra persona (sin botón), cancelada y `409`, `403` (vencido), sin entrada del aviso, y marcada entre que se abrió y se tocó (`200` con `mine: false` → «Ya está marcada · por …»).
- [X] T015 [US2] Sin conexión: el botón muestra `MARK_NEEDS_CONNECTION` (spec 067) y no pinta la marca; prueba con `OfflineError`.

---

## Fase 5: Historia 3 - Teléfono del hijo y computadora (P2)

- [X] T016 [US3] Pruebas Go del teléfono del hijo en `status` y `taken` (autor = el teléfono, «por Mateo»; solo sus tomas).
- [X] T017 [US3] Prueba de `openNotice` con `scope: 'child'` (abre `/toma#…` y «Ver detalle» lleva a `/hijo/hoy`) y de que `/toma` funciona con la credencial del hijo y sin sesión de Clerk.

---

## Fase 6: Pulido y transversal

- [X] T018 Crear `frontend/e2e/toma-desde-el-aviso.spec.ts` (390 y 1280 px): siembra una consulta con una toma por llegar y un `reminder_devices` con SQL (helper `pg` de las E2E), firma el token con `REMINDER_ACTION_SECRET` del entorno de E2E (HMAC igual que `actiontoken.go`), escribe la entrada en `peditrack-notice` desde la página y abre `/toma#<id>`: marcar → «Marcada a las …» y el detalle de la consulta la muestra marcada; otra cuenta marcó antes → «Ya está marcada · por …»; tratamiento finalizado → «Esta toma ya no está disponible.»; token vencido → «Este aviso ya venció.»; `expectNoA11yViolations`. Que `scripts/e2e-local.sh` pase `REMINDER_ACTION_SECRET` al API y a las pruebas si no lo hace.
- [X] T019 Correr `go test ./... -cover`, `npx vitest run --coverage`, `scripts/e2e-local.sh e2e/toma-desde-el-aviso.spec.ts` (y `E2E_PROJECT=webkit`), y las E2E de recordatorios existentes; crapper/dryer/mutator (ub-mode) sobre lo tocado.
- [X] T020 Actualizar `CLAUDE.md` (spec 085), `backend/CLAUDE.md` (endpoint `status`, `taken` con 200/409) y `frontend/CLAUDE.md` (`features/doseNotice/`, ruta `/toma`, `openNotice`); en `BACKLOG.md` la prueba del dueño en un iPhone real (SC-004).

---

## Dependencias

- Fase 1 → Fase 2 → Fase 3 (MVP) → Fases 4 y 5 (independientes entre sí) → Fase 6.
- T007, T008 y T009 son paralelas entre sí y con T005–T006 (frontend contra backend).

## Paralelo

- Backend (T005, T006) y frontend (T007–T009) a la vez una vez terminada la Fase 2.

## Estrategia

MVP = Fases 1–3: el padre toca el aviso y marca. Luego los estados (US2), el teléfono del hijo (US3) y la E2E. La prueba real en
iPhone es del dueño.
