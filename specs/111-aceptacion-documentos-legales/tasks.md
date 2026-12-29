---
description: "Tareas de la spec 111: aceptar los Términos y el Aviso de privacidad"
---

# Tareas: Aceptar los Términos y el Aviso de privacidad

**Entrada**: `specs/111-aceptacion-documentos-legales/` — spec.md, plan.md, research.md (R1–R13), data-model.md,
contracts/api.md, contracts/ui.md, quickstart.md.

**Pruebas**: obligatorias (constitución, Principio VI): > 90 % unitaria en Go y React; E2E de los flujos críticos a 390 y
1280 px con `scripts/e2e-local.sh`. Cada tarea de código escribe **primero** su prueba (TDD, ub-mode) en el `_test.go` /
`.test.ts(x)` que nombra. `crapper` y `dryer` al cerrar cada fase; `mutator` una vez al final, sobre los archivos nuevos.

**Organización**: por historia de usuario (US1–US3 de spec.md). Las defensas D1–D12 del plan se citan donde se implementan.

**Abierto para el abogado**: FR-020 (evidencia al borrar la cuenta; T010 es **provisional**) y la redacción final de las
casillas. Ninguna tarea los decide; T044 los deja como requisito para producción. **Nada de `legal/` se edita en esta spec.**

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- Las rutas son relativas a la raíz del repositorio.

---

## Fase 1: Configuración

- [X] T001 Crear `backend/migrations/0048_legal_acceptances.sql` (confirmar antes que 0048 siga libre en `origin/develop`; solo aditiva, sin `BEGIN`/`COMMIT`), según data-model.md:
  - Tabla `legal_acceptances`: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `account_id UUID NOT NULL REFERENCES accounts(id)`, `terms_version TEXT NOT NULL`, `privacy_version TEXT NOT NULL`, `consent_version TEXT NOT NULL`, `accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `UNIQUE (account_id, terms_version, privacy_version, consent_version)`.
  - `ALTER TABLE accounts ADD COLUMN legal_notice_seen TEXT NULL`.
  - Sin IP ni navegador (FR-017) y sin rellenar cuentas anteriores.
  - Verificar con `go run ./cmd/migrate status` y aplicarla a la base local de pruebas.
- [X] T002 [P] Agregar `marked` `^16.0.0` (la versión de `site/package.json`) a `dependencies` de `frontend/package.json` y actualizar su lockfile. Consultar antes su documentación vigente (Context7) para `lexer`.
- [X] T003 [P] Crear los textos iniciales en `backend/internal/legal/texts/`: `versions.json` (listas `terms`, `privacy` y `consent`; una versión cada una, id = fecha del día en que se implementa, `draft: true`, `material: true`), `terms/<version>.md` y `privacy/<version>.md` (copias exactas de `legal/terminos-y-condiciones.md` y `legal/aviso-de-privacidad.md`) y `consent/<version>.json` con `documents`, `healthData` y `declaration`, con los textos aprobados en contracts/ui.md §1. `documents` lleva los enlaces `(/terminos)` y `(/aviso-de-privacidad)`.

---

## Fase 2: Fundamental (bloquea todas las historias)

### Backend

- [X] T004 Catálogo de versiones en `backend/internal/legal/catalog.go` con prueba en `catalog_test.go`: `go:embed` de `texts/`; `Load()` valida y devuelve la vigente (última de cada lista) y las que bastan (desde la última `material` hasta la vigente), sin comparar fechas (R3).
  - Errores de carga: `version` que no es `AAAA-MM-DD` con sufijo opcional `-2`, `-3`…; repetida o fuera de orden; borrador que no es la última; primera versión no `material`; `summary` vacío desde la segunda o de más de 300 caracteres; archivo faltante; versión final sin `sha256`, con huella distinta o con texto entre corchetes.
  - `Document(name)` devuelve el Markdown sin el título, sin el bloque `>` de borrador inicial y sin la línea «Última actualización»; fines de línea normalizados a LF antes de comparar o calcular la huella (R2).
  - Probar las reglas con catálogos de muestra: varias versiones seguidas, dos documentos que cambian a la vez, y una aceptada que ya no está en la lista (no basta).
- [X] T005 Candados de contenido en `backend/internal/legal/texts_test.go` (D3, D4, D5): el catálogo real carga; cada `legal/*.md` de Términos y Aviso, normalizado, es igual a la última versión, y si no, el mensaje dice qué hacer (si la última es borrador, copiar; si es final, agregar una versión y decidir `material` y `summary`); si alguna versión no es borrador, `legal/estado.json` tiene `reviewedByLawyer: true`. Las tres casillas no usan palabras que interpreten datos de salud (FR-005).
- [X] T006 Repositorio en `backend/internal/legal/repository.go` con pruebas contra Postgres en `repository_test.go`: `Insert(ctx, tx, accountID, versions)` con `ON CONFLICT DO NOTHING` (repetir conserva la primera fecha, FR-015); `StateOf(ctx, accountID)` → `never|outdated|accepted`, última aceptación y cambios desde ella (los menores no cerrados con `accepted`; vacío con `never`); `Pending(ctx, accountID)`, una sola consulta por el índice único; `SetNoticeSeen`. Probar que una aceptación nueva no toca la anterior.
- [X] T007 Validación de `legalAcceptance` en `backend/internal/legal/acceptance.go` con prueba en `acceptance_test.go`: sin objeto → `legal_acceptance_required`; algún valor que no sea `true` → `legal_acceptance_incomplete`; alguna versión que no es la vigente → `legal_version_outdated` (contracts/api.md).
- [X] T008 `GET /legal/current` y `GET /legal/documents/{document}` en `backend/internal/legal/handler.go` (por `*httpx.Responder`, con comentarios Swagger) con prueba en `handler_test.go`: formas de contracts/api.md; documento desconocido → 404 `legal_document_not_found`. Registrarlas como públicas en `backend/internal/server/router.go`, con `Deps.Legal`, bajo el límite general; probar en `router_test.go` que responden sin sesión y agregar `legal` a `publicRoute` en `deletion_router_test.go`.
- [X] T009 Arranque en `backend/cmd/api/main.go` con la regla en `backend/internal/legal/drafts.go` y prueba en `drafts_test.go` (D5, R10): con algún texto vigente en borrador, `LEGAL_ALLOW_DRAFTS=true` o `FRONTEND_ORIGIN` vacío o en `localhost` → arranca; cualquier otro caso → error que nombra la variable y los textos. Compartir la detección de localhost de `backend/internal/server/swagger.go` en vez de copiarla, sin que `legal` importe `server` (sería un ciclo). Un catálogo inválido tampoco deja arrancar. Anotar la variable en `DEPLOY.md` y `backend/MAP.md` en este mismo PR.
- [X] T010 **Provisional (FR-020)**: paso `DELETE` de `legal_acceptances` en `purgeSteps` de `backend/internal/accountdeletion/purge.go`, antes de `accounts`, con un comentario que diga que es provisional, que decide el abogado y que las opciones están en research R9. Prueba en `purge_test.go`: la evidencia se va con la cuenta y `TestPurge_KnowsEveryTable` pasa. Que el nombre de la prueba diga `Provisional`.

### Frontend

- [X] T011 [P] Textos en `frontend/src/features/legal/legalText.ts` (todos los de contracts/ui.md menos los de las casillas, que vienen del servidor) con prueba `legalText.test.ts`: sin palabras que interpreten datos de salud (lista `FORBIDDEN` de `features/childRecord/recordText.test.ts`) y sin «no se comparten con terceros».
- [X] T012 [P] Cliente en `frontend/src/features/legal/api.ts` y `useLegal.ts` con pruebas: `fetchCurrent`, `fetchDocument` (sin cabecera de sesión); claves `['legal', 'current']` y `['legal', 'document', name]`; raíz `legal` en `PERSISTED_ROOTS` de `frontend/src/shared/offline/persistPolicy.ts`, con su prueba.
- [X] T013 [P] `frontend/src/features/legal/LegalText.tsx` con prueba: `lexer` de `marked` → elementos de React, **sin** `dangerouslySetInnerHTML`; el HTML crudo se pinta como texto; tablas como lista, como en el sitio; enlaces internos por el router, externos en otra pestaña y otros esquemas (`javascript:`) sin enlace. Encabezados, listas anidadas y negritas de los dos documentos reales.
- [X] T014 `LegalDocumentPage.tsx` y `LegalDocumentDialog.tsx` en `frontend/src/features/legal/` con pruebas (ui.md §3), cargados aparte para que `marked` no pese en el arranque: título, «Versión del …», aviso de borrador, cargando, error con «Reintentar» y sin conexión sin copia. En la ventana, Escape cierra y el foco regresa al enlace. Rutas públicas `/terminos` y `/aviso-de-privacidad` en `frontend/src/App.tsx`; regreso a «Mi cuenta» con sesión y a «Iniciar sesión» sin ella. Teléfono y web por separado.
- [X] T015 [P] En `site/src/content/legal.ts`, tomar la fecha de Términos y Aviso de `backend/internal/legal/texts/versions.json` cuando su última versión sea final; con borrador, como hoy; «Privacidad y seguridad» sigue con `estado.json`. Prueba en `content.test.ts`.

**Punto de control**: `/terminos` y `/aviso-de-privacidad` abren en la app sin sesión; nada más cambia para nadie. `crapper` y `dryer`.

---

## Fase 3: Historia 1 - Aceptar al crear la cuenta (P1) 🎯 MVP

**Objetivo**: ninguna cuenta nueva se crea sin aceptar, por ningún camino, y queda la evidencia.

**Prueba independiente**: crear una cuenta por cada camino (correo, Google, invitación), en teléfono y en web: sin las casillas no se crea; con ellas queda una fila con las versiones que muestra `GET /legal/current`.

### Backend

- [X] T016 [US1] `account.Repository.Create` y `LinkLegacyAccount` en `backend/internal/account/repository.go` guardan la aceptación en la misma transacción, con pruebas en `repository_test.go`: si falla la aceptación no queda cuenta ni hijos, y al revés (FR-007).
- [X] T017 [US1] `POST /accounts` en `backend/internal/account/handler.go` y `service.go` con pruebas en `handler_test.go` (D1, D2), en el orden de contracts/api.md: sesión → cuerpo → sesión que ya tiene cuenta (200 como hoy, sin exigir nada) → aceptación → correo → vincular o crear.
  - Sin el objeto: 400 `legal_acceptance_required` con «Actualiza la app para crear tu cuenta.»; 400 `legal_acceptance_incomplete`; 409 `legal_version_outdated`. En los tres, 0 filas en `accounts`.
  - Actualizar con un ayudante común las pruebas que llaman `POST /accounts`: `account/handler_test.go`, `server/router_test.go` y `errorlog/repository_test.go`.
- [X] T018 [US1] Sección `legal` en toda respuesta de cuenta (`backend/internal/account/model.go`, `handler.go`), con la forma de contracts/api.md y pruebas de los tres estados. Regenerar Swagger (`internal/docs/`).

### Frontend

- [X] T019 [P] [US1] `frontend/src/features/legal/AcceptanceFields.tsx` con prueba (ui.md §1): tres casillas sin marcar con el texto del servidor; enlaces que abren la ventana sin marcar la casilla; toda la fila marca, 44 px o más; «Marca esta casilla para continuar.» ligado a cada una y foco en la primera; esqueleto que reserva el espacio; «No pudimos cargar los documentos.» con «Reintentar». Con 404 (API anterior) se comporta como no cargado.
- [X] T020 [P] [US1] `createAccount` en `frontend/src/features/account-signup/api.ts` y `types.ts` manda `legalAcceptance` y distingue los 409 por `error`: `email_already_exists` y `legal_version_outdated`. Pruebas en `api.test.ts`.
- [X] T021 [US1] `useSignupForm.ts` y `useAccountSignup.ts` en `frontend/src/features/account-signup/` con pruebas en `useSignupForm.emailVerification.test.tsx` y `AccountSignupForm.test.tsx` (FR-008, R7): si falta una casilla no se llama a Clerk; con `legal_version_outdated` se vuelven a pedir los textos, se desmarcan, sale el aviso, se regresa a `form` aunque estuviera en el código del correo, se conserva lo escrito y el siguiente envío no repite el alta en Clerk. Comprobar qué pasa hoy con otros errores en ese paso; si están mal, anotarlo aparte, no arreglarlo aquí.
- [X] T022 [US1] Casillas en `SignupPhone.tsx` y `SignupWeb.tsx` (`frontend/src/features/account-signup/`), justo arriba del botón, con pruebas; quitar de `SignupWeb.tsx` «Al crear la cuenta aceptas que… No se comparten con terceros.» (FR-005, SC-008) y buscar que no quede otra frase igual en `frontend/src`.
- [X] T023 [P] [US1] Casillas en `frontend/src/features/account-signup/CompleteGoogleSignupPage.tsx`, con prueba, incluido el aviso por versión nueva.
- [X] T024 [P] [US1] Casillas en `CreateAccount` de `frontend/src/features/family/InvitationPage.tsx`, entre el apellido y «Continuar», con prueba; una invitación vencida se comporta como hoy.
- [X] T025 [US1] `frontend/src/features/legal/LegalLinks.tsx` y la frase «Antes de crear tu cuenta con Google te pediremos aceptar…» junto al botón de Google en el registro y en `frontend/src/features/auth/LoginPage.tsx`, con pruebas; son también los enlaces que «Iniciar sesión» tiene sin sesión (FR-010). `GoogleSignupButton.tsx` no exige casillas.
- [X] T026 [US1] `frontend/e2e/helpers.ts`: `fillSignup` marca las tres casillas; `seedAccount` y `secondPerson` leen `GET /legal/current` y mandan `legalAcceptance`; un ayudante marca las casillas en los flujos de invitación que crean cuenta. Correr con `scripts/e2e-local.sh` las E2E que usan esos formularios.
- [X] T027 [US1] `frontend/e2e/aceptar-documentos.spec.ts` (390 y 1280 px): registro con correo sin casillas → señaladas y sin cuenta; abrir y cerrar los Términos conserva lo escrito; con casillas → cuenta y una fila con las versiones vigentes (`queryDb`); «Ya casi terminas» y la invitación también las piden. Accesibilidad con `a11y.ts` en claro y oscuro, y letra al 200 %.

**Punto de control**: US1 se puede publicar sola. `crapper` y `dryer`. **Antes de fusionar, el dueño pone `LEGAL_ALLOW_DRAFTS=true` en el API de Railway de DEV.**

---

## Fase 4: Historia 2 - Leer los documentos cuando quiera (P2)

**Objetivo**: con o sin sesión se llega a los documentos, y «Mi cuenta» dice qué se aceptó y cuándo.

**Prueba independiente**: con una cuenta que ya aceptó, abrir los dos desde «Mi cuenta»; sin sesión, desde el registro y el inicio de sesión; la descarga trae la misma versión y fecha.

- [X] T028 [P] [US2] `frontend/src/features/legal/LegalCard.tsx` con prueba (ui.md §6), en `frontend/src/features/account/AccountPage.tsx` entre la descarga y «Eliminar mi cuenta»: fecha, un toque a cada documento (SC-004) y cómo retirar el consentimiento; sin aceptación no inventa fecha.
- [X] T029 [P] [US2] Tabla `aceptaciones` (`terminos_version`, `aviso_version`, `casillas_version`, `aceptado_el`) en `backend/internal/dataexport/collect.go`, solo en la descarga propia, y su renglón en el `LEEME.txt` de `write.go`. Pruebas en `legal_test.go`: está en la propia y no en la de los hijos de una familia (FR-019).
- [X] T030 [US2] Ampliar `frontend/e2e/aceptar-documentos.spec.ts`: leer desde «Mi cuenta» y sin sesión, y seguir un enlace entre documentos; accesibilidad.

**Punto de control**: `crapper` y `dryer`.

---

## Fase 5: Historia 3 - Aceptar de nuevo cuando algo importante cambia (P3)

**Objetivo**: con la aceptación pendiente no se usa la app hasta aceptar, sin perder lo escrito, sin dejar a nadie sin salida y sin detener tratamientos.

**Prueba independiente**: con una cuenta que aceptó la versión anterior y otra que nunca aceptó, publicar una versión importante y otra que no lo es, y ver qué se le pide a cada una.

### Backend

- [X] T031 [US3] `POST /accounts/{accountId}/legal-acceptance` y `PUT /accounts/{accountId}/legal-notice` en `backend/internal/legal/handler.go`, con `ownsAccount` en `router.go` y pruebas en `handler_test.go` y `router_test.go` (D10): 200 con `legal` en `accepted`; repetir devuelve la primera fecha; 400, 409, 401 sin sesión y 403 de otra cuenta; el aviso responde 204 también si ya estaba visto.
- [X] T032 [US3] Guarda `RequireAccepted` y `AllowedWhilePending` en `backend/internal/legal/middleware.go`, después de `RequireNotPending` en `router.go`, con la prueba nueva `backend/internal/server/legal_router_test.go` (D6, D7, D8, D12): recorre **todas** las rutas con `chi.Walk`, como `deletion_router_test.go`, y comprueba 409 `legal_acceptance_pending` fuera de la lista de research R4, que cada ruta de la lista existe y que la guarda no la bloquea.
  - Casos aparte: `never` y `outdated`; sesión sin cuenta pasa; leer y cancelar la suscripción 200, contratar 409; `reminder-devices/remove` funciona; cuenta en pausa → gana `account_deletion_pending`; el 409 no se escribe en `error_logs`; una falla de la base no deja pasar.
- [X] T033 [P] [US3] Prueba D9 en `backend/internal/server/legal_router_test.go`, con la aceptación de la dueña pendiente: «Tomada» desde el aviso, el teléfono del hijo, la vista del médico y otro Tutor siguen funcionando, y el recordatorio se sigue enviando.

### Frontend

- [X] T034 [P] [US3] `frontend/src/shared/accountPause.ts` dispara un evento propio con el 409 `legal_acceptance_pending`, con prueba nueva `accountPause.test.ts`; la respuesta original se puede seguir leyendo.
- [X] T035 [P] [US3] `frontend/src/features/plans/CancelRenewal.tsx` (botón, ventana, carga y error) sacado de `PlanActions.tsx` sin cambiar «Planes»: `PlansSubscription.test.tsx` pasa sin tocarse. Además, en `frontend/src/features/plans/api.ts`, un 404 sin JSON es `not_found`, con prueba en `subscriptionApi.test.ts` (R13).
- [X] T036 [US3] `frontend/src/features/legal/AcceptanceRequest.tsx` con prueba (ui.md §4): encabezados de `never` y `outdated`, «Qué cambió» solo con `outdated`, casillas, «Aceptar y continuar», error que conserva lo marcado, versión que cambia al enviar, y salidas: descargar, eliminar y cerrar sesión. Fondo opaco, foco en el título, Tab dentro, Escape no cierra. Teléfono y web por separado.
- [X] T037 [US3] «Tu suscripción» en `AcceptanceRequest.tsx`, con `CancelRenewal` y `useSubscription`, y pruebas (D12): solo consulta con plan propio `paid`; visible con `active` y `grace`; nada con gratis, plan de la familia, plan dado a mano, `ended` o 404; esqueleto al final; error de consulta con «Reintentar» y Mercado Pago; al cancelar, «No se renovará; tu plan sigue hasta …» recibe el foco y las casillas siguen igual. Con la confirmación abierta, la solicitud suelta el teclado.
- [X] T038 [US3] `frontend/src/features/legal/AcceptanceGate.tsx` con prueba, dentro de `PausedAccountGate` en `frontend/src/App.tsx` (D11, R5): las rutas siguen montadas e inertes; aparece por la cuenta en memoria o por el evento de T034 y **nunca pide la cuenta por su lado** antes de ese evento; `legal` ausente (API anterior) no es pendiente; no aparece sin conexión ni en las rutas exentas de R5; al aceptar se vuelven a pedir los datos y lo escrito sigue ahí.
- [X] T039 [US3] Orden de ventanas (ui.md §4) en `frontend/src/features/home/WelcomeDisclaimer.tsx` y `frontend/src/features/firstUse/FirstUseGuide.tsx`: esperan a que no haya nada pendiente; nunca dos a la vez. Pruebas en sus archivos; un «Entendido» no cuenta como aceptación (FR-026).
- [X] T040 [P] [US3] `frontend/src/features/legal/UpdatedNotice.tsx` con prueba, en `frontend/src/features/home/HomePage.tsx`, arriba de «Tu día» (ui.md §5): resumen, «Leer» y «Cerrar», que lo guarda en la cuenta; si no se pudo guardar, sigue ahí (FR-025).
- [X] T041 [US3] E2E en `frontend/e2e/aceptar-documentos.spec.ts` (390 y 1280 px), con un ayudante en `helpers.ts` que deja pendiente una cuenta con `queryDb`: aceptar y seguir; no se pide en un segundo navegador; descargar, eliminar y cancelar la eliminación, y cerrar sesión (el dispositivo queda dado de baja); cancelar la renovación con `seedActiveSubscription` y la solicitud sigue; una consulta a medio escribir se conserva; sin conexión no aparece. Accesibilidad en claro y oscuro, y letra al 200 %.

**Punto de control**: `crapper` y `dryer`. Desde aquí las cuentas de prueba de DEV verán la solicitud.

---

## Fase 6: Pulido

- [x] T042 [P] `DEPLOY.md`: «Cómo publicar una versión de los documentos», paso a paso: editar `legal/`, copiar, renglón en `versions.json`, importante o no, resumen, huella y `reviewedByLawyer`. Comprobar que Cloudflare publique el sitio también cuando solo cambia `versions.json`.
- [x] T043 [P] `FEATURES.md` (entrada de la spec con los pasos pendientes del dueño), `backend/CLAUDE.md`, `backend/MAP.md` (paquete y variable), `frontend/CLAUDE.md` y `site/CLAUDE.md`. En `backend/CLAUDE.md`, la regla nueva: una ruta que deba funcionar con la aceptación pendiente va en `AllowedWhilePending`.
- [x] T044 [P] `LANZAMIENTO.md`, Fase 11: marcar «La app pide aceptar…» y agregar como **requisitos para abrir producción** la respuesta del abogado a FR-020 (hoy se borra con la cuenta, provisional), la redacción final de las casillas, publicar las tres primeras versiones finales y comprobar que producción no tenga `LEGAL_ALLOW_DRAFTS`.
- [x] T045 Recorrer a mano `quickstart.md` en local, a 390 y 1280 px, incluidos los candados 17 a 19 y publicar una versión de prueba importante y otra que no lo es (sin guardarlas en git); medir SC-003 (menos de 30 segundos). Anotar los resultados en `specs/111-aceptacion-documentos-legales/quickstart.md`.
- [x] T046 Suites completas (`go test ./... -cover`, `npx vitest run --coverage`, pruebas de `site/`, `scripts/e2e-local.sh`), `govulncheck`, Swagger al día y `mutator` una vez sobre `backend/internal/legal/` y `frontend/src/features/legal/`; corregir lo que salga. **Resultado (2026-12-28)**: Vitest 4,234 (98.7 % de líneas), sitio 236 y Go completo, salvo `TestGiven_TheLocalDateCannotBeBeforeTheConsultationsOwn` (ajena: mezcla fecha local y UTC, falla en local desde las 18:00). E2E en local: la spec nueva y las 14 de los flujos que toca; la suite E2E completa la corre el CI. `mutator`: Go, 146 mutantes y 7 vivos equivalentes; app, 209 y 26 vivos (equivalentes, obligados por TypeScript o que no se notan).

---

## Dependencias

- **Fase 1 → Fase 2 → historias.** T004 necesita T003; T006 y T010 necesitan T001 y T004; T008, T009 y T005 necesitan T004. T013 y T014 necesitan T002.
- **US1**: T016 → T017 → T018. En la app, T019 y T020 → T021 → T022; T023 y T024 necesitan T019 y T020; T026 necesita T017 y T022 a T024; T027 al final. **T017 y T026 van juntas**: con el API exigiendo la aceptación, las E2E sin T026 fallan todas.
- **US2** necesita T018 (fecha en la respuesta) y T014 (documentos). No depende de US3.
- **US3** necesita T018 y T019. T032 después de T031: sin la ruta de aceptar, la guarda no tendría salida. T036 → T037 (con T035) → T038 → T041. **T032 y T038 se publican juntas**: la guarda sin la pantalla dejaría la app en errores.
- **Pulido** al final; T044 no se cierra marcando la respuesta del abogado como resuelta.

## Requisitos y tareas

| Requisitos | Tareas |
|---|---|
| FR-001 a FR-006, FR-009 | T019, T022 a T025, T027 |
| FR-007, FR-008 | T016, T017, T021 |
| FR-010 a FR-013 | T005, T008, T012 a T015, T025, T028 |
| FR-014 a FR-018 | T001, T003 a T006, T016, T031 |
| FR-019 | T029 |
| **FR-020** | **T010 (provisional), T044; decide el abogado** |
| FR-021, FR-022 | T004 a T006, T042 |
| FR-023, FR-024 | T032, T036 a T039, T041 |
| FR-025, FR-026 | T031, T039, T040 |
| FR-027 | T004, T005, T009, T014 |
| FR-028 | T019, T027, T036, T041 |
| FR-029 | T033 |

## Paralelismo de ejemplo

- Fase 2: T011, T012, T013 y T015 en paralelo con el backend T004 a T010.
- US1: T019 y T020 mientras avanza T016 a T018; después T023 y T024 a la vez.
- US2: T028 y T029 a la vez.
- US3: T034, T035 y T040 mientras avanza T031 a T033.
- Pulido: T042, T043 y T044 a la vez.

## Estrategia

1. **MVP = Fases 1 a 3 (US1)**: desde ahí toda cuenta nueva queda con evidencia. Es lo que hace falta para el lanzamiento, junto con US2.
2. **Tres PR a `develop`**, uno por historia: 1) Base + US1; 2) US2; 3) US3 + Pulido. Cada uno se revisa y se prueba solo y agrega a `FEATURES.md` lo que publica.
3. El paso del dueño en Railway DEV va **antes** de fusionar el primer PR.
4. Cada PR con su E2E corrida en local antes del push y los ajustes de la revisión juntos en un solo push.
