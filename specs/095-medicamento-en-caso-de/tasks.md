---
description: "Tareas de la spec 095: medicamento «en caso de» (por razón necesaria)"
---

# Tareas: Medicamento «en caso de» (por razón necesaria)

**Entrada**: `specs/095-medicamento-en-caso-de/` (spec.md, plan.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md)

**Pruebas**: obligatorias (constitución, Principio VI). Las unitarias deben superar el 90 % en Go y en React, y hay E2E del flujo a 390 y 1280 px. Cada tarea de código incluye sus pruebas en el `_test.go` / `.test.ts(x)` de su archivo. Se sigue ub-mode: TDD, `crapper` (CRAP < 10), `dryer` y `mutator` sobre lo nuevo, y commits pequeños con push de la rama.

**Organización**: por historia de usuario (US1–US5 de spec.md).

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- Las rutas son relativas a la raíz del repositorio

---

## Fase 1: Configuración

- [X] T001 Crear `backend/migrations/0044_as_needed_medications.sql` (cabecera `-- specs/095: …`, **sin `BEGIN;`/`COMMIT;`**, aditiva), exactamente como `data-model.md`:
  - en `medications`: `ADD COLUMN kind TEXT NOT NULL DEFAULT 'scheduled'` con CHECK `kind IN ('scheduled','as_needed')`, `ADD COLUMN indication TEXT NULL`, `ALTER COLUMN frequency_hours DROP NOT NULL`, `ALTER COLUMN duration_days DROP NOT NULL` y el CHECK `medications_kind_shape` (`scheduled` ⇒ frecuencia y duración presentes e indicación nula; `as_needed` ⇒ frecuencia, duración y `start_time` nulos e indicación con `char_length` 1–200);
  - la tabla `as_needed_doses`: `id UUID PK DEFAULT gen_random_uuid()`, `medication_id UUID NOT NULL REFERENCES medications(id)` sin cascada, `given_at TIMESTAMPTZ NOT NULL`, `note TEXT NULL CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 200)`, `recorded_by_account_id UUID NULL REFERENCES accounts(id)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at TIMESTAMPTZ NULL`;
  - el índice `as_needed_doses_medication_given (medication_id, given_at DESC, id)`.

  Aplicarla localmente con `cd backend && go run ./cmd/migrate apply` y comprobar que `scripts/check-migrations.sh` pasa.

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T002 [P] En `backend/internal/consultation/model.go` agregar:
  - en `Medication`: `Kind string` (constantes `KindScheduled = "scheduled"` y `KindAsNeeded = "as_needed"`), `Indication *string` y `AsNeeded *AsNeededInfo`;
  - los tipos `AsNeededInfo{Count int, Last *GivenDose, Doses []GivenDose}` y `GivenDose{ID, GivenAt, Note *string, RecordedBy *uuid.UUID, RecordedByName *string, UpdatedAt *time.Time}`;
  - la constante `MaxGivenPerMedication = 500`.

  En `errors.go` agregar `ErrNotAsNeeded`, `ErrNotScheduled`, `ErrMedicationEnded`, `ErrRecordOnly`, `ErrGivenNotFound`, `ErrGivenForbidden`, `ErrGivenLimit`, `ErrKindChange`, `ErrGivenFuture` y `ErrGivenBeforeConsultation`. `FrequencyHours` y `DurationDays` siguen siendo `int` (research R4).
- [X] T003 En `backend/internal/consultation/repository.go`, al leer los medicamentos (`getByID` y las lecturas que hacen `SELECT … FROM medications`, incluido `export_batch.go`):
  - leer `kind`, `indication` y `coalesce(frequency_hours,0)`/`coalesce(duration_days,0)`;
  - para los `as_needed`, cargar sus `as_needed_doses` con el nombre de pila del autor, en orden `given_at DESC, id`, y llenar `AsNeeded` (en el lote, con una sola consulta extra para todos los medicamentos).

  Prueba en `asneeded_test.go`: una fila `as_needed` insertada con SQL se lee con `FrequencyHours = 0` y sin tomas programadas.
- [X] T004 En `backend/internal/consultation/handler.go` (`medicationResponse`/`toMedicationResponse`) agregar a la respuesta `kind`, `indication` y `asNeeded {count, last, doses}`, con `frequencyHours`/`durationDays` en `null` cuando el tipo es `as_needed`, y el objeto `GivenDose` de `contracts/api.md`:
  - `recordedByName` es el nombre de pila;
  - `canEdit` es verdadero para el autor o un actor `Full` (lo da `access.FromContext`).

  Agregar las pruebas del JSON.
- [X] T005 [P] Crear `frontend/src/features/asNeeded/types.ts` (`GivenDose`, `AsNeededInfo`, `AsNeededItem` del bloque) y ampliar `frontend/src/features/consultations/types.ts`:
  - `Medication.kind: 'scheduled' | 'as_needed'`;
  - `indication: string | null`;
  - `frequencyHours: number | null` y `durationDays: number | null`;
  - `asNeeded: AsNeededInfo | null`.

  Corregir los usos que asumían `number` sin cambiar su comportamiento para `scheduled`.
- [X] T006 [P] Crear `frontend/src/features/asNeeded/asNeededText.ts` con todos los textos de `contracts/ui.md`: «En caso de», «Con horario», «Indicación», la ayuda, «Última: hoy 03:10 · por Luis», «Aún no hay tomas registradas.», «Registrar toma», «Ya no se usa desde el 9 dic · 4 tomas registradas», «Luis registró una toma a las 03:10. ¿Registrar otra?», «Registrar una toma necesita conexión.» y los errores.

  Crear también `asNeededText.test.ts`, una prueba de redacción que prohíbe «próxima», «siguiente toma», «ya puedes», «puedes dar», «máximo», «faltan», «demasiado» y «alerta»; se copia de `features/illnessLog/illnessLogText.test.ts`.
- [X] T007 [P] Crear `frontend/src/features/asNeeded/logic.ts` (+ test), con funciones puras:
  - `lastLine(info, now)`, que devuelve «hoy/ayer/1 dic HH:MM · por X»;
  - `groupByDay(doses, now)`, con los grupos «Hoy», «Ayer» y «1 dic»;
  - `recentByOther(info, actorAccountId, now)`, que devuelve la toma de otra persona registrada hace < 10 min o null;
  - `defaultGivenAt(now)`.

**Punto de control**: `go test ./internal/consultation/...` y `npx vitest run src/features/asNeeded` pasan. El detalle de una consulta sin «en caso de» responde igual que antes, más `kind: "scheduled"`.

---

## Fase 3: Historia 1 - Guardar un medicamento «en caso de» (P1) 🎯 MVP

**Objetivo**: capturar y ver el tipo «En caso de» sin tomas, sin avisos y sin contar como tratamiento activo.

**Prueba independiente**: quickstart 1–4 y 11.

- [X] T008 [US1] En `backend/internal/consultation/service.go` (`validateCreateConsultationInput`) y `handler.go` (`createMedicationRequest` con `kind` e `indication`), validar por tipo:
  - sin `kind` se toma `scheduled` (lo de hoy);
  - con `as_needed` se exige una `indication` de 1–200 caracteres ya recortada (`indication: required | too_long`) y se descartan frecuencia, duración y `startTime`;
  - un `kind` desconocido da `kind: invalid`.

  Pruebas en `service_test.go`.
- [X] T009 [US1] En `backend/internal/consultation/repository.go` (`insert`), insertar `kind` e `indication` (con frecuencia y duración NULL en `as_needed`) y no llamar a `generateDoseSchedule` para un `as_needed`. Vale para la consulta de un hijo y para la propia (`CreateOwn`).

  Agregar pruebas en `asneeded_test.go` que fijen lo siguiente:
  - el `as_needed` no tiene filas en `doses`;
  - `checkPlan` permite a una cuenta gratuita con un tratamiento activo guardar una consulta solo con `as_needed` (FR-025);
  - `GetOverview` no lo cuenta como activo ni en «Tomas de hoy»;
  - una consulta «solo registro» lo admite.
- [X] T010 [US1] Agregar pruebas en `backend/internal/reminder/` (p. ej. `asneeded_test.go`) que demuestren que una consulta con solo un `as_needed` no genera candidatos en `ClaimDueDoses` ni en `ClaimDueChildDevices` (SC-002).
- [X] T011 [US1] En `backend/internal/consultation/edit.go` / `edit_handler.go` (`checkMedications`, `updateMedicationRequest`), para la edición:
  - un medicamento existente que llega con otro `kind` responde 400 `kind_change`;
  - la indicación de un `as_needed` se corrige;
  - un medicamento nuevo `as_needed` se inserta sin tomas;
  - quitar un `as_needed` con filas en `as_needed_doses` da 409 `medication_has_marks`, revisado con la fila bloqueada; sin tomas, se borra.
  - un `as_needed` nunca pasa por `reschedule`.

  Pruebas en `edit_test.go`.
- [X] T012 [US1] En `backend/internal/consultation/repository.go` (`ExtendTreatment`) y `handler.go`, un `as_needed` responde 400 `details: not_scheduled`. Agregar la prueba.
- [X] T013 [P] [US1] En `frontend/src/features/consultations/MedicationFieldset.tsx` y `ConsultationForm.tsx`:
  - agregar el segmentado «Con horario | En caso de» con `shared/ui/selection.ts`;
  - con «En caso de», ocultar y vaciar frecuencia, duración y primera toma y mostrar «Indicación» (textarea, contador desde 160/200, error «Escribe cuándo se da, como lo indicó el médico.»);
  - al volver a «Con horario», descartar la indicación;
  - en la petición mandar `kind` e `indication`;
  - al editar, deshabilitar el segmentado de un medicamento guardado y mostrar la ayuda «El tipo no se cambia una vez guardado.».

  Pruebas en los `.test.tsx` existentes, en los dos diseños.
- [X] T014 [P] [US1] Crear `frontend/src/features/asNeeded/AsNeededCard.tsx` (+ test), la versión de solo lectura de esta historia:
  - nombre, etiqueta neutra «En caso de» (el estilo de `RecordOnlyBadge`) e indicación;
  - «Aún no hay tomas registradas.» o «Última: …»;
  - sin calendario, barra, «Recorrer» ni «Finalizar tratamiento».

  En `ConsultationDetailPage.tsx` (y en la tarjeta de medicamentos del detalle) usar `AsNeededCard` cuando `kind === 'as_needed'`, y en «solo registro» mostrar solo el nombre, la etiqueta y la indicación.
- [X] T015 [US1] En `frontend/src/features/consultations/TreatmentCalendar.tsx` (y donde se asigna `--color-med-N` y el número), calcular el índice y el color **solo con los medicamentos `scheduled`**, para que un «en caso de» intercalado no mueva el color de los demás. Agregar la prueba.

**Punto de control**: se guarda y se ve un Motrin «en caso de»; amoxicilina sigue igual; sin avisos ni «Tratamiento activo».

---

## Fase 4: Historia 2 - Registrar que se dio y ver la última toma (P1)

**Objetivo**: registrar, corregir y borrar tomas con su autor; «Última» y la lista.

**Prueba independiente**: quickstart 5–8.

- [X] T016 [US2] Crear `backend/internal/consultation/asneeded.go` (+ `asneeded_test.go`) con `Repository.RecordGiven`, `UpdateGiven` y `DeleteGiven`, cada una en una transacción con `SELECT … FROM medications m JOIN consultations c … FOR UPDATE OF m`.
  - Al registrar se revisa que el medicamento sea de esa consulta (si no, `ErrMedicationNotFound`), que sea `as_needed` (`ErrNotAsNeeded`), que la consulta no sea `record_only` (`ErrRecordOnly`), que no esté finalizado (`ErrMedicationEnded`, solo al registrar) y que haya < 500 tomas (`ErrGivenLimit`).
  - `given_at` no puede pasar de `r.now() + 2 min` (`ErrGivenFuture`) y su fecha local, con `utcOffsetMinutes` del cuerpo o `consultations.utc_offset_minutes`, no puede ser anterior a `consultations.consult_date` (`ErrGivenBeforeConsultation`).
  - La nota se recorta: vacía queda en nil y con más de 200 caracteres es un error.
  - Corregir y borrar: solo el autor o `Full` (la regla de `mayChange` de `illnesslog/repository_write.go`; si no, `ErrGivenForbidden`); se permiten con el medicamento finalizado; `updated_at` se pone a `now`.

  Las pruebas cubren cada regla, dos registros a la vez (se guardan los dos) y que un Cuidador corrige lo suyo pero no lo de otra persona.
- [X] T017 [US2] Crear `backend/internal/consultation/asneeded_handler.go` (+ test) con `RecordGiven` (201), `UpdateGiven` (200) y `DeleteGiven` (204).
  - Mapear los errores según `contracts/api.md`: 400 con `details` (`givenAt: future|before_consultation`, `note: too_long`, `not_as_needed`, `record_only`), 409 `medication_ended`, 422 `given_limit_exceeded`, 403 y 404.
  - Escribir todo con `*httpx.Responder`; la nota y la hora solo viajan en el cuerpo.
  - Agregar las anotaciones de Swagger.
- [X] T018 [US2] Registrar en `backend/internal/server/router.go` las rutas `POST /consultations/{consultationId}/medications/{medicationId}/given`, `PATCH …/given/{givenId}` y `DELETE …/given/{givenId}` con `seesConsultation`.
  - Agregar sus filas a `routes()` de `router_test.go`: la dueña, un Tutor, un Cuidador y un Tutor de familia vencida llegan; un extraño recibe 403.
  - Confirmar que ninguna está en `AllowedWhilePending` ni bajo `/child-device`.
  - Regenerar Swagger (`go run github.com/swaggo/swag/cmd/swag init -g cmd/api/main.go -o internal/docs --pd`).
- [X] T019 [P] [US2] Crear `frontend/src/features/asNeeded/api.ts` y `hooks.ts` (+ tests).
  - `useRecordGiven`, `useUpdateGiven` y `useDeleteGiven` mandan `utcOffsetMinutes` del teléfono.
  - Tras escribir, invalidan `['consultation', id]` y `['as-needed', subjectKey]`.
  - Usan `networkMode: 'always'`; sin conexión, `OfflineError` muestra «Registrar una toma necesita conexión.».
- [X] T020 [US2] Crear `frontend/src/features/asNeeded/RecordGivenDialog.tsx` (+ test), con la hoja desde abajo en el teléfono y el diálogo en la web (patrón de `shared/ui/ConfirmDialog`).
  - Campos: fecha nativa y `TimeField` (spec 036) con la hora de ahora por omisión, y la nota.
  - Con `recentByOther`, antes de guardar pregunta «Luis registró una toma a las 03:10. ¿Registrar otra?».
  - En modo «Corregir» agrega «Borrar toma» con confirmación neutral.
  - Los errores del servidor se muestran con los textos de `asNeededText`.
- [X] T021 [US2] Completar `AsNeededCard.tsx` con «Registrar toma» (botón secundario, solo si no está finalizado ni es «solo registro»), «Tomas registradas (N)» agrupadas por día (plegable si hay más de 5) y «Corregir» solo donde `canEdit`. Probarlo en los dos diseños.

**Punto de control**: registrar y ver «Última: hoy HH:MM · por <nombre>» en el detalle; el Cuidador registra y no corrige lo ajeno.

---

## Fase 5: Historia 3 - Bloque «En caso de» en el hijo y en `/yo` (P2)

**Objetivo**: registrar sin buscar la consulta.

**Prueba independiente**: quickstart 9.

- [X] T022 [US3] En `backend/internal/consultation/asneeded.go`, agregar `Repository.AsNeededForChild(childID)` y `AsNeededForPerson(accountID)`.
  - Devuelven los `as_needed` con `ended_at IS NULL` de consultas no `record_only` de esa persona (las propias con `child_id IS NULL AND account_id = $1`).
  - Incluyen `consultationId`, `doctorName`, `consultationDate`, `name`, `indication`, `last` y `count`.
  - Orden: `last.given_at DESC NULLS LAST`, `consult_date DESC`, `created_at`, `id`.

  Probarlo, incluido que una consulta propia nunca aparece en el hijo.
- [X] T023 [US3] Agregar los handlers `ListAsNeededForChild`/`ListAsNeededForPerson` en `asneeded_handler.go` y las rutas `GET /children/{childId}/as-needed` (`seesChild`) y `GET /accounts/{accountId}/as-needed` (`seesPerson`) en `router.go`, con sus filas en `router_test.go`. Probar que el teléfono del hijo no las alcanza y regenerar Swagger.
- [X] T024 [P] [US3] Crear `frontend/src/features/asNeeded/AsNeededBlock.tsx` (+ test) y el hook `useAsNeeded(subject)` (clave `['as-needed', subjectKey]`, refresco cada 60 s).
  - Cada fila lleva nombre, indicación, «Última», «Registrar toma» (abre `RecordGivenDialog`) y «Ver consulta».
  - Sin elementos, el bloque no se muestra.
- [X] T025 [US3] Montar `AsNeededBlock` **después de «Hoy»** en el detalle del hijo (`features/childDetail/`, en los dos diseños), en `/yo` (`features/profile/ProfilePage.tsx`) y en `/personas/:accountId` (`SharedProfilePage.tsx`), sin pastilla en `SectionIndex`. Agregar una prueba que fije que la tarjeta del hijo del inicio no cambia.
- [X] T026 [P] [US3] Agregar la raíz `as-needed` a `PERSISTED_ROOTS` en `frontend/src/shared/offline/persistPolicy.ts` (+ su prueba), para que sin conexión se vea lo último y registrar diga que necesita conexión (FR-023).

**Punto de control**: el bloque aparece en el hijo y en `/yo`, y lo registrado ahí se ve en la consulta.

---

## Fase 6: Historia 4 - El OCR propone «en caso de» (P2)

**Objetivo**: proponer el tipo y la indicación desde la receta.

**Prueba independiente**: quickstart 12.

- [X] T027 [P] [US4] En `frontend/src/features/consultations/prescriptionText.ts` (+ `prescriptionText.test.ts`), hacer que `MedicationHint` gane `asNeeded?: boolean` e `indication?: string`.
  - Detectar en el bloque del medicamento, sin acentos ni mayúsculas y con límites de palabra: `en caso de`, `si hay`, `si presenta`, `por razon necesaria`, `prn` y `sos`.
  - La indicación se copia desde esa frase hasta el fin de la línea, en el texto original, recortada a 200. Excepción: si el médico escribió antes de la frase un intervalo («C/8 HRS SI HAY DOLOR»), la indicación empieza en ese intervalo y lo conserva como texto (ver el caso de prueba de abajo).
  - Con `asNeeded`, no proponer `frequencyHours` ni `durationDays`.
  - Casos de prueba: «MOTRIN SUSP. 5 ML EN CASO DE FIEBRE», «PARACETAMOL C/8 HRS SI HAY DOLOR» (la indicación conserva el intervalo que escribió el médico como texto, «C/8 HRS SI HAY DOLOR», hasta el fin de la línea y no más; no se propone frecuencia ni duración) y «SALBUTAMOL PRN». Agregar también un caso que no debe cambiar, como «AMOXICILINA C/8 HRS POR 7 DIAS» o «ROSAS» (que contiene «sos» sin límite de palabra).
- [X] T028 [US4] En `frontend/src/features/consultations/ConsultationForm.tsx`, al rellenar con el OCR, poner `kind = 'as_needed'` e `indication` en los medicamentos propuestos así.
  - Entran en el mismo registro de «lo escrito por el OCR» de la #118, para que cambiar de foto lo limpie.
  - Respetar un cambio del padre a «Con horario».

  Agregar las pruebas.

**Punto de control**: con el texto de prueba, el formulario propone el Motrin «En caso de» sin frecuencia.

---

## Fase 7: Historia 5 - «Ya no se usa» (P3)

**Objetivo**: cerrar un medicamento «en caso de», aunque no tenga tomas.

**Prueba independiente**: quickstart 10.

- [X] T029 [US5] En `backend/internal/consultation/repository.go` (`EndTreatment`), un `as_needed` sin terminar se finaliza siempre, aunque no tenga tomas (nunca `ErrNothingToEnd`), y si ya terminó responde idempotente.
  - Probar que después `RecordGiven` responde 409 `medication_ended`, mientras corregir y borrar siguen permitidos.
  - Probar que deja de aparecer en `AsNeededForChild`.
- [X] T030 [US5] En `AsNeededCard.tsx`, para Full, agregar «Ya no se usa» con la confirmación neutral e irreversible de `EndTreatmentDialog` y sus textos propios.
  - Finalizado: «Ya no se usa desde el 9 dic · N tomas registradas», sin «Registrar toma».

  Agregar las pruebas.

**Punto de control**: finalizar sin tomas funciona, y la lista queda en la consulta.

---

## Fase 8: Integraciones y pulido

- [X] T031 [P] Integrar la purga en `backend/internal/accountdeletion/purge.go`.
  - En `purgeSteps`, antes de `medications`: `DELETE FROM as_needed_doses` de los medicamentos de la cuenta, y `UPDATE as_needed_doses SET recorded_by_account_id = NULL` donde la cuenta purgada registró en medicamentos de otras cuentas.
  - `TestPurge_KnowsEveryTable` y una prueba propia deben pasar.
- [X] T032 [P] Agregar `as_needed_doses` al inventario de `backend/internal/childmerge/inventory_test.go`. Se mueve con su consulta, sin `UPDATE` propio. Agregar una prueba de que, tras unir, las tomas registradas siguen con su autor.
- [X] T033 [P] Integrar la descarga de datos en `backend/internal/dataexport/collect.go` (+ test).
  - En `medicamentos`, las columnas `tipo` (`con horario`/`en caso de`) e `indicacion`.
  - El CSV `tomas_en_caso_de` (`medicamento_id`, `fecha_hora`, `nota`, `registrada_por`) insertado después de `medicamentos`.
  - También en `FamilyChildren`.
- [X] T034 [P] Integrar el PDF.
  - `backend/internal/historyexport` y `consultation/export_batch.go` mandan `kind`, `indication` y las tomas registradas.
  - `frontend/src/features/pdfExport/types.ts` y `document/Consultations.tsx` muestran «En caso de · <indicación>» y «3 dic 03:10 · por Luis», sin conteos de dosis programadas.
  - Agregar las pruebas de los dos lados.
- [X] T035 Agregar una prueba que fije que ni la indicación ni las notas llegan a `error_logs` en `backend/internal/consultation/asneeded_test.go` (`TestErrorLogsNeverCarryTheIndication`): se fuerzan errores 400/409 con textos reconocibles y se revisa la tabla.
- [X] T036 Crear el E2E `frontend/e2e/en-caso-de.spec.ts`, que corre a 390 y 1280 px en Chromium y WebKit.
  - Crear una consulta con amoxicilina y Motrin «en caso de» y comprobar que no hay calendario ni tomas del Motrin.
  - Registrar desde el detalle y desde el bloque del hijo.
  - Un Cuidador registra y no ve «Corregir» en la toma ajena.
  - «Ya no se usa».
  - El OCR con una imagen de prueba anonimizada, o con texto inyectado como en las E2E de OCR existentes.

  Correrlo con `scripts/e2e-local.sh e2e/en-caso-de.spec.ts` y con `E2E_PROJECT=webkit` **antes del push**.
- [X] T037 Correr ub-mode sobre lo nuevo (`crapper` con CRAP < 10, `dryer` y `mutator` sobre `asneeded*.go`, `prescriptionText.ts` y `features/asNeeded/`), corregir lo que salga y anotarlo en la bitácora de ub-mode.
- [X] T038 Correr todo: `cd backend && go test ./... -cover`, `cd frontend && npx vitest run --coverage` (> 90 %), `govulncheck ./...` y `scripts/e2e-local.sh`; verificar el formulario y el detalle en el navegador a 390 y 1280 px.
- [X] T039 Actualizar la documentación.
  - `CLAUDE.md`: la entrada de la spec 095.
  - `backend/CLAUDE.md`: la fila de `internal/consultation` y la `0044` en la lista de migraciones.
  - `frontend/CLAUDE.md`: `features/asNeeded/`.
  - `BACKLOG.md`: marcar «Medicamento por razón necesaria» como hecho y anotar lo que queda fuera (el teléfono del hijo, las tomas en el calendario o en la bitácora, el bloque en la tarjeta del inicio).
- [ ] T040 Abrir el PR a `develop`. Pendientes del dueño: probarlo en un iPhone real y revisar el aviso de privacidad.

---

## Dependencias

- **Fase 1 → Fase 2 → historias.** T002–T004 bloquean el backend de todas las historias; T005–T007 bloquean el frontend.
- **US1 (Fase 3)** va primero: sin el tipo no hay qué registrar.
- **US2 (Fase 4)** depende de US1.
- **US3 (Fase 5)** depende de US2 (usa `RecordGivenDialog` y las rutas de registro).
- **US4 (Fase 6)** depende solo de US1 (T013) y puede ir en paralelo a US2/US3.
- **US5 (Fase 7)** depende de US2 (usa `AsNeededCard` completa y `RecordGiven` para la prueba).
- **Fase 8**: T031–T035 después de US2; T036–T040 al final.

## Ejemplos de paralelo

- Fase 2: T002, T005, T006 y T007 a la vez (Go y React, archivos distintos).
- Fase 3: T013 y T014 (frontend) mientras se hacen T008–T012 (backend).
- Fase 4: T019 mientras se hacen T016–T018.
- Fase 6 completa en paralelo con las fases 4 y 5.
- Fase 8: T031, T032, T033 y T034 a la vez.

## Estrategia

- **MVP = Fases 1–4 (US1 + US2)**: guardar el «en caso de» sin tomas falsas y registrar cuándo se dio. Ya quita el problema que vio el dueño.
- Después, US3 (el bloque, lo más útil a media noche), US4 (OCR) y US5 (cerrar).
- Commits pequeños por tarea o por par de tareas, y push de la rama según se avanza (ub-mode); el PR al final, con todo el CI en verde.
