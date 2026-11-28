---
description: "Tareas de la spec 082: bitácora de temperatura y síntomas"
---

# Tareas: Bitácora de temperatura y síntomas durante la enfermedad

**Entrada**: `specs/082-bitacora-enfermedad/` (spec.md, plan.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md)

**Pruebas**: obligatorias (constitución, Principio VI): unitarias > 90 % en Go y React y E2E del flujo crítico a 390 y 1280 px. Cada tarea de código incluye sus pruebas en el mismo archivo `_test.go` / `.test.ts(x)` que se nombra.

**Organización**: por historia de usuario (US1–US5 de spec.md).

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- Rutas relativas a la raíz del repositorio

---

## Fase 1: Configuración

- [X] T001 Crear la migración `backend/migrations/0042_illness_log.sql` (cabecera `-- specs/082: …`) con las tablas `illness_log_entries` e `illness_log_symptoms` exactamente como `data-model.md`: `child_id` nulo = titular y FK compuesta `(child_id, account_id)` → `children(id, account_id)`; `utc_offset_minutes SMALLINT NOT NULL CHECK BETWEEN -840 AND 840`; `temperature_tenths SMALLINT NULL CHECK BETWEEN 300 AND 450`; `measure_site TEXT NULL CHECK IN ('axillary','oral','rectal','ear','forehead')` y `CHECK (measure_site IS NULL OR temperature_tenths IS NOT NULL)`; `note TEXT NULL CHECK char_length(note) BETWEEN 1 AND 500`; `consultation_id UUID NULL REFERENCES consultations(id)`; `created_by_account_id`, `corrected_by_account_id` nulables a `accounts(id)`; `CHECK (corrected_at IS NOT NULL OR corrected_by_account_id IS NULL)`; `version INTEGER NOT NULL DEFAULT 1`; los tres índices parciales; `illness_log_symptoms` con PK `(entry_id, symptom_code)`, `ON DELETE CASCADE` y FK a `symptoms(code)`. Aplicarla en la base local.

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T002 [P] Crear `backend/internal/illnesslog/model.go` y `errors.go`: `Entry`, `Input` (recordedAt, utcOffsetMinutes, temperature *float64, measureSite, symptomCodes, note, consultationID, expectedVersion), `Subject` (ChildID *uuid / AccountID), `MaxPerSubject = 5000`, errores `ErrEmpty`, `ErrFuture`, `ErrBeforeBirth`, `ErrTemperatureRange`, `ErrMeasureSite`, `ErrNoteTooLong`, `ErrSymptomNotAvailable`, `ErrConsultationInvalid`, `ErrForbidden`, `ErrNotFound`, `ConflictError{CurrentVersion}`, `ErrLimitExceeded`, `ErrPlanRequired`
- [X] T003 [P] Crear `backend/internal/illnesslog/validate.go` (+ `validate_test.go`): temperatura 30.0–45.0 con un decimal a décimas, lugar solo con temperatura y del enum, nota recortada (vacía → nil, > 500 → error), «al menos uno» (temperatura, nota o síntoma), hora no más de 5 min en el futuro (reloj inyectable)
- [X] T004 Agregar la tabla a la unión de hijos para que `TestMerge_KnowsEveryChildTable` siga en verde: `UPDATE illness_log_entries SET child_id, account_id` en la lista de movimientos de `backend/internal/childmerge/repository.go` y la entrada en `mergeMoves` de `backend/internal/childmerge/inventory_test.go`
- [X] T005 Agregar la purga en `backend/internal/accountdeletion/purge.go` (+ su prueba): `UPDATE illness_log_entries SET created_by_account_id = NULL` / `corrected_by_account_id = NULL` donde sea la cuenta purgada, y `DELETE FROM illness_log_entries WHERE account_id = $1` antes de borrar `children`/`accounts`
- [X] T006 [P] Crear `frontend/src/features/illnessLog/types.ts`, `api.ts` (lista, alta, corrección, baja, gráfica sobre `apiBase(subject)` de `shared/subject.ts`; el criterio y la nota solo en el cuerpo) y `hooks.ts` (claves `['illness-log', subjectKey, …]`, refresco cada 60 s, invalidación tras escribir) con sus pruebas
- [X] T007 [P] Crear `frontend/src/features/illnessLog/illnessLogText.ts` (todos los textos de `contracts/ui.md`, formato «38.5 °C», lugares en español, «por Ana», «Corregida el … por …») y `illnessLogText.test.ts` (prueba de redacción: prohíbe «fiebre» como texto de la app, «febril», «alta», «baja», «normal», «riesgo», «preocup», «promedio», «deberías», «recomend»; copia de `growthLogic.test.ts` / `childRecord/recordText.test.ts`)

**Punto de control**: la migración aplica, `go test ./internal/childmerge/... ./internal/accountdeletion/...` pasa.

---

## Fase 3: Historia 1 - Anotar y ver la lista (P1) 🎯 MVP

**Objetivo**: un padre anota temperatura, síntomas o nota de un hijo y la ve en la lista.

**Prueba independiente**: crear tres anotaciones (solo temperatura, solo síntoma, solo nota) y verlas de la más reciente a la más antigua.

- [X] T008 [US1] Implementar en `backend/internal/illnesslog/repository.go` (+ `repository_test.go` contra Postgres): `Create` en una transacción que bloquea la fila del hijo (`FOR UPDATE`), revisa el nacimiento con la fecha local (`recordedAt + utcOffsetMinutes`), el tope de 5000, que la consulta ligada sea del mismo hijo y que los síntomas estén activos, e inserta la anotación y sus síntomas; `List` paginado por cursor `recordedAt|id` (50 por omisión, máx. 100, filtro `consultationId`), con nombres de pila del autor y de quien corrigió, síntomas con nombre (también los retirados), la consulta ligada (doctor y fecha) y `total`
- [X] T009 [US1] Implementar `backend/internal/illnesslog/service.go` (+ prueba): orquesta validación y repositorio, calcula `canEdit` (`actor.Full` o autor) 
- [X] T010 [US1] Implementar `backend/internal/illnesslog/handler.go` (+ `handler_test.go`): `GET` y `POST /children/{childId}/illness-log` con `*httpx.Responder`, errores de `contracts/api.md` (400 `validation` con `fields`, 422 `illness_log_limit_exceeded`), mensajes fijos sin datos de salud en `error_logs`
- [X] T011 [US1] Registrar en `backend/internal/server/router.go` `GET`/`POST /children/{childId}/illness-log` con `seesChild` (nivel Mark escribe), cablear el handler en `backend/cmd/api/main.go`, y comprobar en una prueba que no hay rutas de bitácora bajo `/child-device` y que las escrituras no están en `AllowedWhilePending`
- [X] T012 [P] [US1] Crear `frontend/src/features/illnessLog/IllnessLogForm.tsx` (+ prueba): fecha nativa y `shared/ui/TimeField` (ahora por omisión), temperatura con sufijo «°C» que acepta coma o punto, chips de lugar (selección azul, `shared/ui/selection.ts`) activos solo con temperatura, `SymptomPicker`, nota con contador de 500, «Ligar a una consulta» (tratamiento activo primero, «Ninguna» por omisión), `StickyActionBar` en el teléfono, `useDiscardGuard`, los errores de `contracts/ui.md`, dos diseños con `useIsDesktop`
- [X] T013 [P] [US1] Crear `frontend/src/features/illnessLog/EntryRow.tsx` y `groupByDay.ts` (+ pruebas): fila con hora, temperatura y lugar, `SymptomChips`, nota, «por Ana», corrección y consulta ligada como enlace; grupos «Hoy», «Ayer», «Martes 1 dic» en hora local; sin colores de alerta
- [X] T014 [US1] Crear `frontend/src/features/illnessLog/IllnessLogPage.tsx` y `IllnessLogNewPage.tsx` (+ pruebas): encabezado `PageHeader` con «Anotar», lista con «Cargar más», vacío «Todavía no hay anotaciones.», frase fija al pie, dos diseños; rutas `/children/:childId/bitacora` y `/children/:childId/bitacora/nueva` en `frontend/src/App.tsx`
- [X] T015 [US1] Crear `frontend/src/features/illnessLog/IllnessLogSection.tsx` y agregarla a `SECTIONS` y al índice de `frontend/src/features/consultations/ChildDetailPage.tsx` después de «Actividades» (3 más recientes, «Ver toda la bitácora», «Anotar» secundario), con prueba en los dos diseños
- [X] T016 [US1] Mostrar «Anotado en la bitácora» (lista con `consultationId`) en `frontend/src/features/consultations/ConsultationDetailPage.tsx` solo cuando hay anotaciones ligadas, con prueba

**Punto de control**: Historia 1 completa y probable sola (MVP).

---

## Fase 4: Historia 2 - Gráfica de temperatura (P2)

**Objetivo**: con el plan completo, ver las temperaturas anotadas en el tiempo.

**Prueba independiente**: con temperaturas en días distintos, la gráfica muestra sus puntos; en el plan gratuito el servidor responde 422 sin datos y la pantalla muestra «Ver la gráfica».

- [X] T017 [US2] Agregar `Chart` en `backend/internal/illnesslog/repository.go` y `service.go` (+ pruebas): plan de la cuenta dueña del hijo (`a.plan = 'paid'`, como `growth`) decidido **antes** de leer datos (`ErrPlanRequired`), puntos con temperatura en `[from, to]` (máx. 400 días), `first`/`last` del sujeto
- [X] T018 [US2] Agregar `GET /children/{childId}/illness-log/chart` en `handler.go` (422 `freemium_consultation_limit_exceeded` `reason: "illness_chart"` sin `points`) y en `router.go` con `seesChild`, con prueba de handler
- [X] T019 [P] [US2] Crear `frontend/src/features/illnessLog/chartLogic.ts` (+ prueba): periodos 3 d / 7 d / 30 d / Todo, ‹ › por periodos anteriores, rango del eje vertical (mín − 0.5, máx + 0.5, sin líneas de referencia), punto más cercano al tocar, nombre accesible («3 temperaturas del 1 al 3 de diciembre»)
- [X] T020 [US2] Crear `frontend/src/features/illnessLog/TemperatureChart.tsx` y `ChartCard.tsx` (+ pruebas): SVG propio como `growth/GrowthChart.tsx`, puntos y línea en `--color-action`, lectura fija con ‹ ›, vacío «No hay temperaturas anotadas en estos días.», dos diseños; en el plan gratuito, la tarjeta «Ver la gráfica» (reutilizar `growth/GrowthCards.tsx` `ChartLockedCard` o extraerla a `shared/ui`) que abre el aviso único del plan
- [X] T021 [US2] Agregar el motivo `illness_chart` en `frontend/src/features/plans/planCopy.ts` (fila resaltada del modal del plan) con su prueba, y montar `ChartCard` arriba de la lista en `IllnessLogPage.tsx`

---

## Fase 5: Historia 3 - Corregir y borrar (P2)

**Objetivo**: corregir un error de captura o borrar una anotación; el Cuidador solo lo suyo.

**Prueba independiente**: corregir y borrar una anotación propia; un Cuidador recibe 403 al tocar una ajena y no ve la acción.

- [X] T022 [US3] Agregar `Update` y `Delete` en `backend/internal/illnesslog/repository.go` (+ pruebas): bloqueo de la anotación, `expectedVersion` (→ `ConflictError` con la versión actual), regla `actor.Full OR created_by_account_id = actor` en la misma sentencia (→ `ErrForbidden`), anotación de otro sujeto → `ErrNotFound`; `Update` reemplaza síntomas, revisa nacimiento y consulta como `Create`, y solo si algo cambió sube `version` y sella `corrected_by_account_id`/`corrected_at`; `Delete` real con síntomas en cascada
- [X] T023 [US3] Agregar `PUT` y `DELETE /children/{childId}/illness-log/{entryId}` en `handler.go` (403 `illness_log_forbidden`, 404 `not_found`, 409 `illness_log_conflict` con `currentVersion`) y en `router.go` con `seesChild`, con pruebas de permisos para dueña, Tutor de pago, Tutor de familia vencida, Cuidador y una persona sin acceso
- [X] T024 [US3] Crear `frontend/src/features/illnessLog/IllnessLogEditPage.tsx` (+ prueba): `IllnessLogForm` con lo guardado y `expectedVersion`, aviso de conflicto «Otra persona cambió esta anotación.» con «Ver la versión nueva» sin perder lo escrito, «Eliminar anotación» con `shared/ui/ConfirmDialog` («Cancelar» con foco inicial); ruta `/children/:childId/bitacora/:entryId/editar`; `EntryRow` solo abre la corrección con `canEdit`

---

## Fase 6: Historia 4 - Bitácora del titular (P3)

**Objetivo**: el titular anota lo suyo en `/yo`; los Tutores la ven en solo lectura si está compartido.

**Prueba independiente**: una anotación propia no aparece en ningún hijo; con el interruptor de la spec 058 encendido un Tutor la ve sin poder escribir.

- [X] T025 [US4] Extender `repository.go` y `service.go` al sujeto titular (`child_id IS NULL`, fila de `accounts` bloqueada, consulta ligada propia con `child_id IS NULL`, sin revisión de nacimiento) y la gráfica con `supplement.PersonalPlanSQL`, con pruebas que comprueban que nada del titular sale en la lista de un hijo ni al revés
- [X] T026 [US4] Registrar en `router.go` `GET /accounts/{accountId}/illness-log` y `GET …/illness-log/chart` con `seesPerson`, y `POST`, `PUT`, `DELETE` con `fullPerson`; pruebas: titular, Tutor con el interruptor encendido (lee, 403/404 al escribir), Tutor con el interruptor apagado, Cuidador y teléfono del hijo sin acceso
- [X] T027 [US4] Agregar la sección «Bitácora» a `frontend/src/features/profile/ProfilePage.tsx` y en solo lectura a `SharedProfilePage`, y las rutas `/yo/bitacora`, `/yo/bitacora/nueva`, `/yo/bitacora/:entryId/editar` y `/personas/:accountId/bitacora` en `frontend/src/App.tsx` (las mismas páginas con el `Subject` de persona), con pruebas

---

## Fase 7: Historia 5 - La bitácora viaja con los datos (P3)

**Objetivo**: PDF, descarga de datos y unión de hijos la incluyen.

**Prueba independiente**: el PDF trae la tabla «Bitácora», el ZIP trae `bitacora.csv` y la unión mueve las anotaciones con sus autores.

- [X] T028 [P] [US5] Agregar `sections.illnessLog` en `backend/internal/historyexport/` (hijo y titular): las anotaciones del periodo en lote, después de decidir el plan como hoy, con prueba
- [X] T029 [P] [US5] Agregar las entradas `bitacora` y `bitacora_sintomas` en `backend/internal/dataexport/collect.go` (cuenta propia y `POST /family/children-export`), con prueba
- [X] T030 [P] [US5] Agregar el conteo `illnessLogEntries` a la vista previa de `backend/internal/childmerge/` y una prueba de unión que conserva fechas, autores, correcciones y la consulta ligada
- [X] T031 [US5] En `frontend/src/features/pdfExport/`: `illnessLog` en `ExportSections` (`types.ts`), casilla «Incluir la bitácora» activada de inicio en `ExportPanel.tsx` y `document/IllnessLog.tsx` (tabla fecha, hora, temperatura, lugar, síntomas, nota, autor; sin colores) en `HistoryDocument.tsx`, con pruebas
- [X] T032 [US5] Mostrar el conteo de anotaciones en el resumen de la unión de `frontend/src/features/family/merge/`, con prueba

---

## Fase 8: Pulido y transversal

- [X] T033 [P] Agregar la raíz `illness-log` a `PERSISTED_ROOTS` en `frontend/src/shared/offline/persistPolicy.ts` (la gráfica no) y probar que sin conexión «Anotar» dice «Anotar necesita conexión.»
- [X] T034 Crear `frontend/e2e/bitacora.spec.ts` (390 y 1280 px): anotar, rechazar vacío y hora futura, gráfica con plan completo, tarjeta del plan gratuito, corregir, conflicto, Cuidador sin acción sobre lo ajeno, bitácora del titular no visible en el hijo, PDF con la sección; correrlo con `scripts/e2e-local.sh e2e/bitacora.spec.ts` (Chromium y `E2E_PROJECT=webkit`)
- [X] T035 Correr `cd backend && go test ./... -cover` y `cd frontend && npx vitest run --coverage` y subir la cobertura a > 90 % en `internal/illnesslog` y `features/illnessLog`
- [ ] T036 Revisar a 390 y 1280 px en el navegador que ninguna pantalla use rojo, ámbar ni iconos de advertencia y que el contraste sea ≥ 4.5:1
- [X] T037 [P] Actualizar `CLAUDE.md` (entrada de la spec 082), `backend/CLAUDE.md` (`internal/illnesslog`, rutas) y `frontend/CLAUDE.md` (`features/illnessLog/`)
- [X] T038 [P] Marcar la idea como hecha en `BACKLOG.md` y anotar lo que queda fuera (anotar sin conexión, episodios de enfermedad, gráfica en el PDF, avisos para tomar la temperatura) y los pendientes del dueño (aplicar la `0042` en DEV antes del merge, aviso de privacidad)

---

## Dependencias

- Fase 1 → Fase 2 → historias.
- **US1** es la base: US2, US3 y US4 extienden el mismo `repository.go`/`handler.go`, así que van **en orden** US1 → US3 → US2 → US4 si una sola persona trabaja el backend; en el frontend US2 (gráfica) y US3 (corregir) son independientes entre sí.
- **US5** depende de US1 (y de US4 para el PDF del titular).
- Fase 8 al final.

## Paralelo

- Fase 2: T002, T003, T006 y T007 a la vez; T004 y T005 tras T001.
- US1: T012 y T013 a la vez mientras se hace el backend T008–T011.
- US2: T019 a la vez que T017–T018.
- US5: T028, T029 y T030 a la vez.

## Estrategia

1. **MVP**: Fases 1–3 (anotar y ver la lista de un hijo) — ya sirve para contarle al pediatra qué pasó.
2. US3 (corregir/borrar), luego US2 (gráfica), luego US4 (titular), luego US5 (PDF, descarga, unión).
3. Pulido, E2E con `scripts/e2e-local.sh` antes de cada push, documentación y BACKLOG.

## Nota (code review)

- Corregir la fecha de nacimiento de un hijo (spec 064) ahora también la rechaza si queda después de anotaciones de la bitácora (409 `birth_date_conflict` con `illnessLogCount`/`illnessLogEntries`, por su día local); el mensaje de la pantalla las nombra con la misma redacción neutral.
