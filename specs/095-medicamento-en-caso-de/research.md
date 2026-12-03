# Investigación: Medicamento «en caso de»

**Fecha**: 2026-12-03 · **Spec**: [spec.md](spec.md)

Hechos del código tomados de la exploración del 2026-12-03 (rutas con línea al día de `develop` 9abc9eb).

## R1. Dónde vive el tipo: columnas en `medications`, no tabla aparte

- **Decisión**: `medications.kind` (`'scheduled'` por omisión / `'as_needed'`) y `medications.indication` (texto, solo en `as_needed`), en la migración `0044`. `frequency_hours` y `duration_days` pasan a **nulables**, con un CHECK por tipo: `scheduled` ⇒ frecuencia y duración presentes e indicación nula; `as_needed` ⇒ frecuencia, duración y `start_time` nulos e indicación de 1 a 200 caracteres (contados con `char_length`).
- **Justificación**: el medicamento «en caso de» es un medicamento de la consulta en todo lo demás: nombre, orden estable (`ORDER BY created_at, id`), `ended_at` (spec 016), edición (051), listado y búsqueda (031), unión de hijos (074, se mueve con la consulta) y purga. Una tabla aparte duplicaría todo eso.
- **Convivencia de versiones (spec 091, «agregar antes que quitar»)**: quitar un NOT NULL es aditivo. Durante los minutos en que el API anterior sigue atendiendo, solo leería mal un medicamento `as_needed` creado por el API nuevo en ese lapso; el API nuevo lee las columnas con `coalesce(…, 0)` y el modelo de Go conserva `FrequencyHours int`/`DurationDays int` (R4). Riesgo aceptado: un 500 transitorio en el detalle de una consulta recién creada durante el despliegue.
- **Alternativas**: guardar `0` en frecuencia y duración sin cambiar las columnas (rechazada: un dato falso que un `total = duration*24/frequency` futuro dividiría entre cero); tabla `as_needed_medications` (rechazada: duplica orden, edición, fin, unión y purga).

## R2. Las tomas registradas: tabla nueva `as_needed_doses`

- **Decisión**: tabla propia, no filas en `doses`. Columnas: `id`, `medication_id` (FK sin cascada: se borran explícitamente en la purga y al quitar el medicamento, como `doses`), `given_at timestamptz`, `note text` (≤ 200), `recorded_by_account_id` (nulable, FK a `accounts`; nulo tras purgar a su autor, como `doses.taken_by_account_id` desde la 0037), `created_at`, `updated_at`. Índice `(medication_id, given_at DESC)`.
- **Justificación**: `doses` lleva estados derivados (`StatusAt`: pending/due/taken/unregistered/canceled), recordatorios (`dose_reminders`, `reminder/candidates.go`), cobertura por recorrido y el CHECK de autor-solo-si-tomada. Meter ahí tomas «en caso de» obligaría a excluirlas en cada lectura (`checkPlan`, `medicationOverview`, `candidates.go`, `action.go`, calendario, progreso, PDF). En una tabla aparte, **ninguna de esas lecturas cambia**: un medicamento sin filas en `doses` ya no cuenta como activo (`checkPlan`, `repository.go:373`), no sale en «Tomas de hoy» (`medicationOverview`, `:911`) ni avisa (`candidates.go:9`), exactamente como las consultas «solo registro».
- **Sin `account_id` propio**: cuelga de `medication → consultation`, así que la unión de hijos lo mueve con la consulta (igual que `doses`) y no entra en `TestMerge_KnowsEveryTableThatHangsFromTheOwnerAccount`; sí hay que registrarla donde la prueba de inventario lista las tablas que cuelgan del hijo (`TestMerge_KnowsEveryChildTable`, `childmerge/inventory_test.go:104`).
- **Alternativas**: filas en `doses` con `scheduled_at = given_at, taken = true` (rechazada, arriba); anotarlo en la bitácora 082 (rechazada por la decisión 2 del dueño).

## R3. Sin versión en la toma registrada

- **Decisión**: corregir una toma (hora y nota) es «gana el último» sin `expectedVersion`.
- **Justificación**: la toma es de una sola persona (su autor) salvo que intervenga quien puede todo; un choque real es improbable y lo que se pierde es una hora o una nota corta. La bitácora (082) sí lleva versión porque una anotación tiene varios campos y la corrige más gente. YAGNI (Principio V).

## R4. Modelo de Go y respuesta JSON

- **Decisión**: `Medication` gana `Kind string`, `Indication *string`, `AsNeeded *AsNeededInfo` (`Last *GivenDose`, `Doses []GivenDose`). `FrequencyHours`/`DurationDays` siguen `int` en Go (se leen con `coalesce`), pero `medicationResponse` los manda **`null`** cuando `kind = as_needed`. El detalle trae todas las tomas registradas del medicamento (tope 500, R7), de la más reciente a la más antigua.
- **Justificación**: cambiar los `int` a punteros arrastra decenas de usos (generación, edición, recorrido, exportación) que nunca ven un `as_needed` porque no tiene tomas programadas. Mandar `null` mantiene honesto el contrato.

## R5. Validación al crear y editar

- `validateCreateConsultationInput` (`service.go:258`) y `checkMedications` (`edit.go:265`) se ramifican por tipo: con `as_needed` piden `name` e `indication` (1–200, recortada) e **ignoran** frecuencia, duración y `startTime` si llegan (FR-002). Sin `kind` en la petición = `scheduled` (compatibilidad con un frontend anterior).
- **Editar (spec 051)**: un medicamento existente que llega con otro `kind` → 400 `details: kind_change` (FR-003); la indicación se corrige. Quitar un `as_needed` con tomas registradas → el mismo 409 `medication_has_marks` (`removeMedication`, `edit.go:376`), revisado con la fila bloqueada.
- **Consulta «solo registro» (024)**: admite `as_needed`; el detalle no ofrece registrar y el servidor lo rechaza (400 `record_only`).
- **Plan gratuito (030, decisión 3)**: `checkPlan` no cambia; ya solo mira `doses`.

## R6. Fin («Ya no se usa»)

- `Repository.EndTreatment` (`repository.go:720`) hoy devuelve `ErrNothingToEnd` sin tomas por delante. Para `as_needed`: siempre se puede finalizar si `ended_at` es nulo; idempotente si ya terminó (mismo contrato que hoy). Mismo endpoint y mismo nivel (`fullConsultation`).

## R7. Registrar, corregir y borrar

- **Rutas** (todas bajo la consulta, `seesConsultation` = nivel Mark, `router.go:229`): `POST /consultations/{consultationId}/medications/{medicationId}/given`, `PATCH …/given/{givenId}`, `DELETE …/given/{givenId}`. Nunca bajo `/child-device`.
- **Reglas en el repositorio, en una transacción con el medicamento bloqueado (`FOR UPDATE`)**: el medicamento es `as_needed`, de esa consulta, no finalizado (para registrar), la consulta no es `record_only`, menos de 500 tomas; `given_at` no posterior a `now + 2 min` (tolerancia de reloj, como el `ClockSkewLeeway`) ni anterior al **día de la consulta** en la zona del que registra (`utcOffsetMinutes` del cuerpo; si falta, la de la consulta, `utc_offset_minutes`).
- **Autor**: corregir o borrar = autor o `Full` (la regla `mayChange` de `illnesslog/repository_write.go:32`, copiada). El nivel se resuelve con `access.OnConsultation`, que ya da Mark/Full.
- **Corregir y borrar después de «Ya no se usa»** siguen permitidos (FR-015); registrar no (409 `medication_ended`).
- **Plan**: ninguna de las tres pide plan (FR-013).
- **Duplicado reciente (FR-011)**: lo decide el **frontend** con la lista que ya tiene (la toma más reciente de otra persona con `given_at` o `created_at` hace < 10 min); el servidor no lo bloquea (dos tomas reales son válidas).

## R8. Bloque «En caso de» en el detalle del hijo y en `/yo`

- **Decisión**: `GET /children/{childId}/as-needed` (`seesChild`) y `GET /accounts/{accountId}/as-needed` (`seesPerson`, lo propio: la dueña y los Tutores mientras comparte, spec 058). Devuelven los medicamentos `as_needed` **no finalizados** de consultas **no** «solo registro» de esa persona, con `consultationId`, `doctorName`, `consultationDate`, `indication` y `last`; orden: última toma registrada más reciente primero, luego consulta más reciente (US3-4).
- **Por qué no dentro del resumen del hijo** (`/children/{id}/overview`): ese resumen se deriva de las tomas por día y se pide cada 60 s; el bloque es otro dato y otra invalidación. Una petición pequeña aparte, igual que la bitácora.
- Registrar desde el bloque usa la misma ruta de la consulta (R7) e invalida el bloque y el detalle.

## R9. OCR

- `MedicationHint` (`prescriptionText.ts:6`) gana `asNeeded?: boolean` e `indication?: string`. Un patrón sin acentos ni mayúsculas busca en el bloque del medicamento `en caso de`, `si hay`, `si presenta`, `por razon necesaria`, `prn`, `sos` (con límites de palabra) y copia la indicación desde esa frase hasta el fin de la línea, recortada a 200. Con `asNeeded` no se proponen `frequencyHours` ni `durationDays` (FR-019).
- El formulario (`ConsultationForm.tsx`) solo rellena campos vacíos y, desde la #118, limpia lo que el OCR escribió al cambiar de foto: el tipo y la indicación entran en ese mismo registro de lo escrito por el OCR.

## R10. Integraciones

| Área | Cambio |
|---|---|
| PDF (050) | `export_batch.go` (`addMedicationsTo` :84) agrega `kind`, `indication` y las tomas registradas; `ExportMedication` y `document/Consultations.tsx:148` muestran «En caso de · <indicación>» y la lista «3 dic 03:10 · por Luis». |
| Descarga (070) | `dataexport/collect.go`: columnas `tipo` e `indicacion` en `medicamentos` y CSV nuevo `tomas_en_caso_de` (insertado después de `medicamentos`, como `readDoses` :290). |
| Purga (070) | `accountdeletion/purge.go`: `DELETE FROM as_needed_doses` de los medicamentos propios **antes** de `medications` (:91) y `UPDATE … SET recorded_by_account_id = NULL` donde el autor purgado registró en medicamentos de otros. |
| Unión de hijos (074) | Se mueve con la consulta; registrar la tabla en el inventario de `childmerge/inventory_test.go`. |
| Sin conexión (067) | Raíz `as-needed` en `PERSISTED_ROOTS` (`shared/offline/persistPolicy.ts`); el detalle ya está en `consultation`. Las mutaciones ya se rechazan sin conexión (`installConnectivity`); el diálogo dice «Registrar una toma necesita conexión.». |
| Calendario (019/022) | `TreatmentCalendar` y los colores `--color-med-*` se calculan **solo con los medicamentos con horario**, así el número y el color de cada uno no cambian por un «en caso de» intercalado. |
| Teléfono del hijo (047) | Sin cambios: solo ve tomas programadas. |
| Redacción | `asNeededText.ts` + `asNeededText.test.ts`: ninguna frase con «próxima», «siguiente», «ya puedes», «máximo», «faltan», «cada … horas» calculado, ni colores de estado. |

## R11. Selección del tipo en el formulario

- Control segmentado «Con horario | En caso de» por medicamento en `MedicationFieldset.tsx`, con las clases de `shared/ui/selection.ts` (spec 078, azul de acción). Al cambiar a «En caso de» se ocultan y vacían frecuencia, duración y primera toma y aparece «Indicación» (textarea de 2 líneas, contador a partir de 160). Al volver a «Con horario» se descarta la indicación (US1-5).
