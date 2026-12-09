---
description: "Tareas de la spec 105: liga de solo lectura para el pediatra"
---

# Tareas: Liga de solo lectura para el pediatra

**Entrada**: `specs/105-liga-del-pediatra/` — spec.md, plan.md, research.md (R1–R14), data-model.md, contracts/api.md,
contracts/ui.md, quickstart.md.

**Pruebas**: obligatorias (constitución, Principio VI): > 90 % unitaria en Go y React; E2E del flujo crítico a 390 y
1280 px en Chromium y WebKit con `scripts/e2e-local.sh`. Cada tarea de código escribe **primero** su prueba (TDD,
ub-mode) en el `_test.go` / `.test.ts(x)` que nombra. `crapper` y `dryer` al cerrar cada fase; `mutator` una vez al
final, sobre los archivos nuevos. Commits pequeños y push de la rama a medida que se avanza.

**Organización**: por historia de usuario (US1–US4 de spec.md). Las defensas D1–D11 del plan se citan donde se
implementan.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- Las rutas son relativas a la raíz del repositorio.

---

## Fase 1: Configuración

- [X] T001 Crear `backend/migrations/0047_doctor_links.sql` (cabecera `-- specs/105: liga de solo lectura para el pediatra`, sin `BEGIN`/`COMMIT`, solo aditiva) con la tabla `doctor_links` del data-model.md:
  - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`.
  - `child_id UUID NOT NULL`, `account_id UUID NOT NULL`, `FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id) ON DELETE CASCADE` (como `child_device_links` en `0029`).
  - `token_hash BYTEA NOT NULL UNIQUE` (SHA-256, 32 bytes: `CHECK (octet_length(token_hash) = 32)`).
  - `sections TEXT[] NOT NULL CHECK (cardinality(sections) BETWEEN 1 AND 4 AND sections <@ ARRAY['consultations','record','vaccinations','growth']::TEXT[])`.
  - `note TEXT NULL CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 60)`.
  - `expires_at TIMESTAMPTZ NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `CHECK (expires_at > created_at)`.
  - `created_by UUID NULL REFERENCES accounts(id) ON DELETE SET NULL`, `revoked_by UUID NULL REFERENCES accounts(id) ON DELETE SET NULL`.
  - `last_opened_at TIMESTAMPTZ NULL`, `revoked_at TIMESTAMPTZ NULL`, `CHECK (revoked_at IS NULL OR revoked_at >= created_at)`.
  - Índice `idx_doctor_links_child ON doctor_links (child_id, created_at DESC)`.
  - Verificar con `go run ./cmd/migrate status` desde `backend/` y que el check «Migraciones» del PR la acepte (sin `BEGIN`, archivo nuevo).
- [X] T002 [P] Crear el esqueleto de `backend/internal/doctorlink/` (`model.go` con `Section` = `consultations|record|vaccinations|growth`, `Validity` = `24h|7d|30d` → `time.Duration`, `MaxActivePerChild = 5`, `NoteMaxLen = 60`) y de `frontend/src/features/doctorLink/` (`manage/`, `viewer/`, `api.ts`, `doctorLinkText.ts`).

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T003 Mover `NewToken`, `Hash` y `ParseToken` de `backend/internal/childdevice/token.go` a un paquete nuevo `backend/internal/securetoken/securetoken.go` (mismo comportamiento: 32 bytes `crypto/rand`, base64url sin relleno, SHA-256, `ParseToken` rechaza la forma inválida sin tocar la base); mover sus pruebas a `securetoken_test.go`; `childdevice/token.go` delega o sus llamadas pasan a `securetoken`. `go test ./internal/childdevice/... ./internal/securetoken/...` en verde sin cambiar pruebas de comportamiento de `childdevice` (research R1, D1).
- [X] T004 [P] Agregar `PlanLimitDoctorLink = "doctor_link"` junto a `PlanLimitPDFExport` en `backend/internal/consultation/export.go` (o `errors.go`, donde viven los motivos) y cubrirlo en la prueba de motivos existente; el 422 que arma `consultation/handler.go:638` debe devolver `reason: "doctor_link"` (research R5).
- [X] T005 [P] Validaciones puras en `backend/internal/doctorlink/model.go` con prueba en `model_test.go`: `ParseSections([]string)` (1–4, de la lista cerrada, **sin repetidos** → `ErrInvalidSections`), `ParseValidity(string)` (`24h`→24 h, `7d`→168 h, `30d`→720 h; otro → `ErrInvalidValidity`), `NormalizeNote(*string)` (recorta; vacía → `nil`; > 60 caracteres (runes) → `ErrInvalidNote`); `State(link, now)` → `active|revoked|expired` (data-model «Estados»).
- [X] T006 Repositorio en `backend/internal/doctorlink/repository.go` con pruebas contra Postgres en `repository_test.go` (patrón de `childdevice/links_test.go`):
  - `Create(ctx, childID, actorAccountID, sections, validity, note)`: una transacción; `SELECT … FOR UPDATE` sobre la fila del hijo; `consultation.RequirePaid(ctx, childID, PlanLimitDoctorLink)` dentro de la transacción (o con la misma conexión) → `*PlanLimitError`; cuenta ligas vigentes (`revoked_at IS NULL AND expires_at > now()`) y con 5 → `ErrLimit`; genera el token con `securetoken.NewToken`, guarda `securetoken.Hash`; `expires_at = now() + validity` calculado en el servidor; devuelve `Link` y el token en claro (una sola vez).
  - `List(ctx, childID)`: vigentes (más nueva primero) y anteriores con `coalesce(revoked_at, expires_at) > now() - interval '90 days'` (más reciente primero) con `endedAt`/`endReason`; `createdBy` con el nombre de pila de la cuenta o `nil` si se borró.
  - `Revoke(ctx, childID, linkID, actorAccountID)`: liga de otro hijo → `ErrNotFound`; ya cortada → devuelve la misma (idempotente); vencida → `ErrEnded`; si no, `revoked_at = now()`, `revoked_by`.
  - Prueba D2: la fila guardada no contiene el token en ninguna columna.
- [X] T007 Repositorio `Open(ctx, tokenHash)` en `backend/internal/doctorlink/repository.go` con pruebas en `repository_test.go`: en una consulta busca la liga por `token_hash` y exige `revoked_at IS NULL`, `expires_at > now()`, hijo no oculto (`childhidden.NotHiddenChildSQL`), cuenta dueña **no** en eliminación (spec 070: usar la columna/estado que `accountdeletion` ya usa para la cuenta en pausa) y plan de la familia de pago (misma regla que `RequirePaid`); si todo pasa, `UPDATE doctor_links SET last_opened_at = now()` y devuelve `childID`, `sections`, `expiresAt`. Cualquier falla → un único `ErrUnavailable` (research R5, R8). Prueba de tabla con las 7 causas (forma válida pero inexistente, cortada, vencida, hijo oculto, cuenta en eliminación, familia en gratis, y el caso feliz que sí actualiza `last_opened_at`). No se guarda IP ni navegador (FR-021).
- [X] T008 Confirmar en `backend/internal/accountdeletion/purge.go` que la purga borra `doctor_links` (por cascada desde `children` o, si la purga borra tabla por tabla en un orden explícito, agregando `doctor_links` antes de `children`), con prueba en `purge_test.go` que siembra una liga y comprueba que no queda (research R9).
- [X] T009 Confirmar en `backend/internal/childmerge/repository.go` que unir hijos (spec 074) **borra** las ligas del hijo de origen (por la cascada al borrar el hijo en `:491`; **no** moverlas como `child_device_links` en `:392`), con prueba en el `_test.go` de `childmerge` que siembra una liga en el hijo de origen y comprueba que, tras la unión, no existe y el destino no tiene ligas nuevas (research R9).

**Punto de control**: migración aplicada, repositorio completo y probado; `crapper` y `dryer` sobre `internal/doctorlink` y `internal/securetoken`.

---

## Fase 3: Historia 1 - Dar una liga al pediatra y que la abra (P1) 🎯 MVP

**Objetivo**: un Tutor con plan completo crea una liga con las secciones por omisión y un médico sin cuenta la abre y ve los datos al día.

**Prueba independiente**: crear una liga para un hijo con datos en las cuatro secciones; abrirla sin sesión; se ven exactamente los datos registrados y nada más.

### Backend

- [X] T010 [US1] Armado de la vista en `backend/internal/doctorlink/view.go` con prueba en `view_test.go`: `BuildView(ctx, childID, sections, expiresAt, now)` devuelve el DTO de `contracts/api.md` («Vista del médico») con **solo** las claves de las secciones elegidas (usar punteros/`omitempty` para que una sección no elegida **no aparezca** en el JSON, D8):
  - `child`: `firstName`, `lastName`, `birthDate`.
  - `consultations`: con `consultation.SearchAfterPlan` (todas las del hijo, la más reciente primero, sin filtros) y `consultation.ListWithoutPhoto(ids)` en lote (`export_batch.go`, como `historyexport/service.go:160`); se copian fecha, doctor, síntomas, notas, `finished` y medicamentos con los campos de indicación que ya existen; **no** se copian tomas, quién marcó, fotos ni ids internos (FR-012). Consultas del titular (spec 058) nunca: solo las del `childID`.
  - `record`: `childrecord.Repository.Get` → alergias, tipo de sangre, padecimientos, pediatra de cabecera (FR-013); si `!Exists`, sección presente y vacía.
  - `vaccinations`: `vaccination.Repository.List` **sin** `WithPhotos` (FR-014).
  - `growth`: `growth.Repository.List` (lista de medidas, sin gráfica; research R4).
  - Prueba por cada combinación de secciones (al menos: las 4, solo `record`, `record`+`consultations`) que compara las claves del JSON; prueba que ninguna clave de foto/tomas/familia/plan/nota existe en la salida serializada.
- [X] T011 [US1] Handler `Create` en `backend/internal/doctorlink/handler.go` con prueba en `handler_test.go`: cuerpo `{sections, validity, note}` → 201 `{link, token}` por `*httpx.Responder`; 400 `invalid_sections|invalid_validity|invalid_note`; 409 `doctor_link_limit`; 422 `freemium_consultation_limit_exceeded` con `reason: "doctor_link"` (reutilizar el armado del 422 de `consultation`); la nota nunca se registra en `error_logs` (prueba con nota única sembrada).
- [X] T012 [US1] Handler `View` (público) en `backend/internal/doctorlink/handler.go` con prueba en `handler_test.go`: cuerpo `{token}` → `securetoken.ParseToken` (forma inválida → mismo 404 sin tocar la base) → `Open(Hash(token))` → `BuildView` → 200 con cabeceras `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` (D9). Toda falla → `404 {"error":"link_unavailable"}` con `WriteJSONErrorUnlogged` (D5, D6). Prueba de tabla: las 7 causas devuelven estado y cuerpo **idénticos**; `error_logs` queda vacío.
- [X] T013 [US1] Rutas en `backend/internal/server/router.go` con prueba en `router_test.go`: `POST /children/{childId}/doctor-links` con `fullChild` (D11) y `POST /doctor-links/view` **fuera** de Clerk y con `strictMW` (como `/child-device/redeem`, `router.go:188`; D7). Pruebas: sin sesión → 401 en la de creación; Cuidador → 403; la pública responde sin cabecera de autorización; la pública lleva el limitador estricto (21.º intento en un minuto → 429). Cablear el paquete en `backend/cmd/api/main.go`.

### Frontend

- [X] T014 [P] [US1] Textos en `frontend/src/features/doctorLink/doctorLinkText.ts` (todos los de `contracts/ui.md`) con prueba `doctorLinkText.test.ts` de palabras prohibidas (Principio I; copiar la lista `FORBIDDEN` de `features/childRecord/recordText.test.ts` y sumar «alto», «bajo», «atrasad», «normal», «riesgo», «alerta») (research R13).
- [X] T015 [P] [US1] Cliente en `frontend/src/features/doctorLink/api.ts` con prueba `api.test.ts`: `createDoctorLink(childId, body)` con `withAuthHeader`; `viewDoctorLink(token)` **sin** cabecera de autorización, `POST` con el token en el cuerpo y `cache: "no-store"`; mapea 404 → `{ kind: "unavailable" }` y error de red → `{ kind: "offline" }`. Prueba: la URL de `viewDoctorLink` no contiene el token (D3).
- [X] T016 [US1] Formulario y liga creada en `frontend/src/features/doctorLink/manage/CreateLinkForm.tsx` y `LinkCreated.tsx` con pruebas: cuatro casillas marcadas, vigencia `7d` por omisión, nota con contador de 60, «Elige al menos una sección.» sin secciones, botón desactivado sin conexión (texto de la spec 067), errores 409/422 (modal de límite existente); la liga creada muestra `${origin}/medico#${token}` en un campo de solo lectura con [Copiar] y [Compartir] (`navigator.share` si existe) y el aviso «Esta liga solo se muestra ahora…». Hoja desde abajo en teléfono, panel en web (`useIsDesktop`).
- [X] T017 [US1] Pantalla `frontend/src/features/doctorLink/manage/DoctorLinksPage.tsx` (por ahora: encabezado, botón «Crear liga» y la liga creada; la lista llega en US2) con diseño `Phone`/`Web` separados y prueba de componente; ruta `/children/:childId/liga-medico` dentro de `RequireSession` en `frontend/src/App.tsx`; fila «Liga para el médico» en `MoreRows` de `frontend/src/features/childDetail/ChildDetailParts.tsx` **solo** con acceso completo (prueba: no aparece para Cuidador).
- [X] T018 [US1] Vista del médico en `frontend/src/features/doctorLink/viewer/DoctorViewPage.tsx` con pruebas: ruta pública `/medico` en `frontend/src/App.tsx` fuera de `RequireSession` (como `/hijo`, `App.tsx:604`); lee el token de `location.hash` (sin borrarlo, para que recargar funcione); al montar agrega `<meta name="robots" content="noindex, nofollow">` y `<meta name="referrer" content="no-referrer">` y los quita al desmontar; estados «Cargando…», «No hay conexión. Intenta de nuevo.» [Reintentar] y «Esta liga ya no está disponible.» / «Pide a la familia una liga nueva.» (D5); franja superior con «Consultado el …» y «Liga válida hasta el …» en hora de Ciudad de México; datos del hijo con edad en años y meses (reutilizar el helper de edad existente).
- [X] T019 [P] [US1] Secciones del viewer en `frontend/src/features/doctorLink/viewer/sections/` (`RecordSection.tsx`, `ConsultationsSection.tsx`, `VaccinationsSection.tsx`, `GrowthSection.tsx`) con pruebas: orden Ficha · Consultas · Cartilla · Crecimiento; solo las presentes en la respuesta; «Sin registros» si vienen vacías; consultas sin tomas; tablas en web y listas en teléfono (`useIsDesktop`); solo colores `ink` y neutros (prueba: ningún token de color de estado en las clases).
- [X] T020 [P] [US1] Hoja de impresión del viewer (`print:` de Tailwind o `@media print` en el componente): oculta botones y controles, conserva la franja con la hora de consulta; prueba de componente que los controles llevan la clase de ocultar al imprimir.
- [X] T021 [P] [US1] Privacidad del viewer: `frontend/public/_headers` suma una regla `/medico` con `X-Robots-Tag: noindex, nofollow` y `Referrer-Policy: no-referrer`; la clave de consulta `doctor-link-view` **no** entra en `PERSISTED_ROOTS` (`frontend/src/shared/offline/persistPolicy.ts`), con prueba en `persistPolicy.test.ts` de que `shouldPersist(['doctor-link-view', …])` y `shouldPersist(['doctor-links', …])` son `false` (D9, D10). Revisar que el viewer no carga recursos de terceros (fuentes e íconos ya propios).

**Punto de control**: US1 funciona de punta a punta en local; `crapper` y `dryer`.

---

## Fase 4: Historia 2 - Ver mis ligas y cortarlas (P1)

**Objetivo**: los Tutores ven sus ligas con su última apertura y las cortan al momento.

**Prueba independiente**: crear una liga, abrirla, ver «Abierta por última vez»; cortarla y comprobar que la vista del médico ya no muestra datos al recargar.

- [X] T022 [US2] Handlers `List` y `Revoke` en `backend/internal/doctorlink/handler.go` con pruebas en `handler_test.go`: `GET /children/{childId}/doctor-links` → `{active, previous}` (cualquier plan); `POST /children/{childId}/doctor-links/{linkId}/revoke` → 200 `{link}`, idempotente, 409 `doctor_link_ended` si venció, 404 si la liga es de otro hijo. Prueba D4: cortar y la siguiente `View` con ese token da 404.
- [X] T023 [US2] Rutas de `List` y `Revoke` en `backend/internal/server/router.go` con `fullChild` y prueba de permisos en `router_test.go` (Tutor 200, Cuidador 403, sin sesión 401; un segundo Tutor de la familia ve y corta las ligas que creó el primero).
- [X] T024 [P] [US2] `listDoctorLinks` y `revokeDoctorLink` en `frontend/src/features/doctorLink/api.ts` con pruebas; claves de TanStack Query `['doctor-links', childId]` (fuera de `PERSISTED_ROOTS`), invalidadas al crear y al cortar.
- [X] T025 [US2] Tarjeta `frontend/src/features/doctorLink/manage/LinkCard.tsx` y lista en `DoctorLinksPage.tsx` con pruebas: nota o «Sin nota», secciones, «Vence el …», «Creada por Ana el …» o «Creada por alguien de la familia», «Abierta por última vez: …» o «Aún no se abre»; [Cortar liga] con confirmación «¿Cortar esta liga? El médico ya no podrá abrirla.» [Cancelar] [Cortar] (desactivado sin conexión); «Anteriores» plegable con «Cortada el …» / «Venció el …»; vacío «Aún no hay ligas para el médico.». Teléfono una columna; web lista a la izquierda y formulario a la derecha.

**Punto de control**: US1 + US2 = MVP completo; `crapper` y `dryer`.

---

## Fase 5: Historia 3 - Elegir qué ve el médico y por cuánto tiempo (P2)

**Objetivo**: las secciones y la vigencia elegidas se respetan de punta a punta.

**Prueba independiente**: crear una liga con solo dos secciones y comprobar que la respuesta y la página solo traen esas dos.

- [X] T026 [US3] Pruebas de punta a punta del backend en `backend/internal/doctorlink/handler_test.go`: crear con `["record","consultations"]` y `validity: "24h"` → `view` sin las claves `vaccinations` ni `growth`; `expiresAt` = creación + 24 h; crear con secciones repetidas o desconocidas → 400; una liga no se edita (no hay ruta `PATCH`/`PUT`: prueba de router que responde 405/404).
- [X] T027 [US3] Pruebas del frontend en `CreateLinkForm.test.tsx` y `DoctorViewPage.test.tsx`: desmarcar dos secciones manda solo las otras dos; el viewer no dibuja títulos de las secciones ausentes; la pantalla de ligas explica «Para cambiarla, córtala y crea otra.» (texto en `doctorLinkText.ts`).

---

## Fase 6: Historia 4 - Lo que pasa cuando el plan termina (P3)

**Objetivo**: el plan se decide en el servidor al crear y al abrir; nada se borra.

**Prueba independiente**: liga creada en pago; la cuenta pasa a gratis → no abre y crear da el aviso de planes; vuelve a pago → abre otra vez hasta su vencimiento original.

- [X] T028 [US4] Pruebas de backend en `backend/internal/doctorlink/handler_test.go`: familia en gratis → `Create` 422 `reason: "doctor_link"`, `List` 200 y `Revoke` 200; `View` de una liga vigente → 404; volver a pago → `View` 200 con el mismo `expiresAt` (FR-024, FR-025). Incluir el caso del invitado cuya familia baja a gratis (spec 032/045).
- [X] T029 [US4] Frontend en `DoctorLinksPage.tsx` con prueba: en gratis, en lugar de «Crear liga» se muestra `PlanAvisoCompacto` (como Suplementos y Familia, spec 034); la lista y «Cortar liga» siguen visibles.

---

## Fase 7: Pulido y aspectos transversales

- [X] T030 E2E `frontend/e2e/liga-medico.spec.ts` (a 390 y 1280 px, Chromium y WebKit, corrida con `scripts/e2e-local.sh e2e/liga-medico.spec.ts` **antes** de hacer push): Tutor crea liga con lo de omisión → abrir `/medico#…` en un contexto **sin sesión** → se ven hijo y secciones, sin menús ni fotos; ninguna petición lleva el token en la URL (`page.on('request')`, D3); la pantalla de ligas muestra la última apertura; cortar → recargar el viewer → «Esta liga ya no está disponible.»; crear otra solo con «Ficha» → el viewer no muestra consultas. Usar los datos semilla de las E2E existentes (plan pago con el proveedor falso).
- [ ] T031 [P] Aviso de privacidad y términos (FR-023, research R14): párrafo en `legal/aviso-de-privacidad.md` y en los términos de `legal/` — la familia puede compartir datos de salud del menor con un tercero mediante una liga temporal, decide qué secciones y por cuánto tiempo, y puede cortarla; PediTrack no guarda datos del médico. Revisar si `CurrentDisclaimerVersion` debe subir (solo si el texto «Antes de empezar» habla de compartir).
- [ ] T032 [P] `FEATURES.md`: entrada de `specs/105-liga-del-pediatra/` (qué hace, dónde vive, rutas, migración `0047`, pendientes del dueño: revisión legal del aviso y prueba en DEV).
- [ ] T033 [P] `backend/CLAUDE.md` y `frontend/CLAUDE.md`: paquetes `internal/doctorlink` e `internal/securetoken`, la ruta pública `POST /doctor-links/view` con limitador estricto, y la ruta pública `/medico` del frontend fuera de `PERSISTED_ROOTS`.
- [ ] T034 [P] `BACKLOG.md`: sección «Spec 105 — liga del pediatra (ideas para después)» con gráfica de crecimiento en la vista, filtro por fechas, código/PIN, QR, aviso a la familia al abrir, bitácora de temperatura (082), fotos y documentos (084/103), purga de ligas viejas (> 90 días) y Plan Consultorio; y marcar como hecha la «liga de solo lectura para el pediatra» en «Qué incluye el plan de pago», corrigiendo esa entrada para que diga lo que ya se construyó.
- [ ] T035 Cobertura y calidad: `cd backend && go test ./... -cover` (> 90 %), `cd frontend && npx vitest run --coverage` (> 90 %); `crapper` (CRAP < 10) y `dryer` (duplicados ≥ 0.8) sobre los archivos nuevos; **`mutator` una vez**, sobre `backend/internal/doctorlink/`, `backend/internal/securetoken/` y `frontend/src/features/doctorLink/`; anotar resultados en el registro de ub-mode.
- [ ] T036 Recorrer `quickstart.md` (escenarios 1–10) en local; dejar anotado qué queda para que el dueño lo pruebe en DEV.

---

## Dependencias

- **Fase 1 → Fase 2 → historias.** T003 (securetoken) y T005–T007 (modelo y repositorio) bloquean todo el backend de las historias.
- **US1 (Fase 3)** es la base: US2 reutiliza el handler, el cliente y la pantalla; US3 y US4 son sobre todo pruebas y ajustes encima de US1+US2.
- **US2** depende de T006 (`List`, `Revoke`) y de T017 (pantalla).
- **US3** depende de US1. **US4** depende de T007 (`Open` con el plan) y de T017/T025.
- **Pulido** al final; T030 necesita US1 y US2 completas.

## Paralelismo de ejemplo

- Fase 2: T004 y T005 en paralelo con T003.
- US1: el frontend T014, T015 y T019–T021 en paralelo entre sí, mientras el backend avanza T010–T013.
- US2: T024 en paralelo con T022/T023.
- Pulido: T031–T034 en paralelo.

## Estrategia

1. **MVP = US1 + US2** (crear, abrir, ver y cortar): sin poder cortar, dar la liga no es seguro, así que no se publica una
   sin la otra.
2. Después US3 (control fino de secciones y vigencia, en su mayoría pruebas) y US4 (plan).
3. Un solo PR a `develop` al terminar la spec, con la E2E corrida localmente antes del push y las rondas de ajustes de la
   revisión juntas en un push.
