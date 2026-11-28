# Investigación: Bitácora de temperatura y síntomas (spec 082)

Todas las decisiones reutilizan piezas que ya existen; no hay dependencias nuevas.

## R1. Un paquete propio, modelado como Crecimiento

- **Decisión**: paquete nuevo `backend/internal/illnesslog` (handler, service, repository, validate, model, errors), con la misma forma que `internal/growth` (spec 063): lista y escritura por hijo, gráfica aparte que decide el plan en el servidor.
- **Justificación**: es el caso más parecido (medidas con fecha por hijo, gráfica del plan completo, lista en cualquier plan). Copiar su forma hace la revisión y las pruebas predecibles.
- **Alternativas**: meterlo en `internal/consultation` (rechazado: la bitácora no cuelga de la consulta; la liga es opcional) o en `internal/growth` (rechazado: mezcla dos registros con reglas de permiso distintas).

## R2. El sujeto: hijo o titular, como las consultas propias

- **Decisión**: cada anotación lleva `account_id` (la cuenta dueña del sujeto) y `child_id` opcional. `child_id` con valor = anotación del hijo; `child_id` nulo = anotación del titular, igual que `consultations` desde la spec 058. Toda consulta de anotaciones de un hijo filtra por `child_id`, así nada del titular aparece en un hijo.
- **Justificación**: es el modelo ya probado de la spec 058; el frontend ya tiene `shared/subject.ts` (`Subject`, `apiBase`, `subjectHref`) para servir las dos rutas con las mismas pantallas.
- **Alternativas**: dos tablas, una de hijos y otra del titular (rechazado: duplica todo el código y las integraciones).

## R3. Permisos: Mark escribe; el autor corrige lo suyo

- **Decisión**:
  - Hijo: lectura y **alta** con `seesChild` (nivel Mark: dueña, Tutores y Cuidadores; un Tutor de familia vencida baja a Mark y sigue anotando). Corregir y borrar también pasan por `seesChild`, y el repositorio exige `actor.Full OR created_by_account_id = actor` en la misma sentencia (copia de la cláusula de desmarcar de `consultation.UpdateDoseStatus`); si no, 403 `illness_log_forbidden`.
  - Titular: lectura con `seesPerson` (el titular; los Tutores solo si el interruptor de la spec 058 está encendido, vía `OwnLevelSQL`); escritura con `fullPerson` (solo el titular).
  - Teléfono del hijo: las rutas no se registran bajo `/child-device`, así que no tiene acceso.
- **Justificación**: decisión 3 del dueño. Reutiliza los guardas existentes de `router.go` y el patrón «la primera marca es de su autor».
- **Alternativas**: un guarda nuevo «Mark-escribe» (rechazado: los guardas actuales ya dan el nivel y la regla del autor vive en el SQL).

## R4. Plan de la gráfica

- **Decisión**: `GET …/illness-log/chart` responde 422 `freemium_consultation_limit_exceeded` con `reason: "illness_chart"` **sin datos** cuando no hay plan. Para un hijo: el plan de la cuenta dueña (`a.plan = 'paid'`, como `growth.Chart`). Para el titular: `supplement.PersonalPlanSQL`. Lista, alta, corrección y baja: cualquier plan.
- **Justificación**: decisión 2 del dueño; igual que la gráfica de crecimiento. El frontend reutiliza la tarjeta «Ver la gráfica» (`growth/GrowthCards.tsx` `ChartLockedCard`) y el aviso único del plan con un motivo nuevo en `planCopy.ts`.

## R5. Hora de la anotación

- **Decisión**: se guarda el instante (`recorded_at TIMESTAMPTZ`) y el desfase de quien anota (`utc_offset_minutes`) para mostrar la hora tal como la vio. Se rechaza una hora más de 5 minutos en el futuro (holgura de reloj) y una fecha local anterior al nacimiento del hijo, revisado con la fila del hijo bloqueada (`FOR SHARE`), como hacen crecimiento y vacunas desde la spec 064.
- **Alternativas**: guardar solo fecha y hora local sin zona (rechazado: rompe el orden entre dispositivos en zonas distintas, ver bugfix/054).

## R6. Temperatura

- **Decisión**: entero en décimas (`temperature_tenths SMALLINT`, 300–450) para evitar errores de redondeo; la API usa un número con un decimal (`38.5`). Lugar de toma opcional, enum de texto `axillary`, `oral`, `rectal`, `ear`, `forehead` (la pantalla dice axilar, oral, rectal, oído, frente).
- **Justificación**: la revisión 30.0–45.0 solo atrapa errores de captura («385»); nunca se muestra como referencia.

## R7. Síntomas

- **Decisión**: tabla `illness_log_symptoms (entry_id, symptom_code)` con FK al catálogo `symptoms` de la spec 012; solo se aceptan síntomas activos al escribir (`ErrSymptomNotAvailable`, como en las consultas); uno retirado se sigue mostrando. Frontend: `SymptomPicker` y `SymptomChips` de `features/consultations/`.
- **Regla «al menos uno»**: temperatura, nota no vacía o un síntoma. Se revisa en el servicio antes de escribir; la base no puede revisarlo entre tablas.

## R8. Correcciones y conflictos

- **Decisión**: columna `version INT` y `expectedVersion` en el `PUT`, como `childrecord` (409 `illness_log_conflict` con la versión actual; guardar sin cambios no sube la versión ni sella la corrección). `corrected_by_account_id`/`corrected_at` y el nombre de pila en la respuesta, como vacunas. Borrar es real (`DELETE`), pide confirmación en la pantalla y también lleva `expectedVersion`.

## R9. Tope

- **Decisión**: `MaxPerSubject = 5000`, revisado en la transacción del alta con la fila del sujeto bloqueada (`children` o `accounts` `FOR UPDATE`, como `growth.InsertInTx`); pasado el tope, 422 `illness_log_limit_exceeded`. Lista paginada por cursor (`before` = `recordedAt|id`), 50 por página.

## R10. Integraciones existentes

| Pieza | Cambio |
|---|---|
| `dataexport/collect.go` (spec 070) | dos entradas nuevas: `bitacora` y `bitacora_sintomas` |
| `accountdeletion/purge.go` (spec 070) | `UPDATE … SET created_by_account_id = NULL, corrected_by_account_id = NULL` donde la autora es la cuenta purgada; `DELETE` de las anotaciones de la cuenta (los síntomas caen en cascada) antes de `children`/`accounts` |
| `childmerge` (spec 074) | `UPDATE illness_log_entries SET child_id, account_id`; agregar la tabla a `mergeMoves`; conteo en la vista previa; `TestMerge_KnowsEveryChildTable` lo exige |
| `historyexport` + `features/pdfExport` (spec 050) | `sections.illnessLog`, casilla «Incluir la bitácora» activada de inicio, una tabla en `document/IllnessLog.tsx`; sin gráfica |
| `shared/offline/persistPolicy.ts` (spec 067) | raíz `illness-log` en `PERSISTED_ROOTS` (la gráfica no) |
| `accountdeletion/middleware.go` | las escrituras **no** entran en `AllowedWhilePending` |
| `ConsultationDetailPage` | lista corta de las anotaciones ligadas (`?consultationId=`) |

## R11. Privacidad

- La nota y los síntomas solo viajan en el cuerpo; los únicos datos en la dirección son ids, el cursor y las fechas del periodo de la gráfica (no son datos de salud). Los mensajes de `error_logs` son fijos.

## R12. Gráfica

- **Decisión**: SVG propio, como `growth/GrowthChart.tsx`, sin librería: puntos y una línea que los une, eje de horas o días según el periodo, eje vertical ajustado a lo anotado (mínimo − 0.5, máximo + 0.5, nunca líneas de referencia), lectura fija con ‹ › y al tocar el punto más cercano. Periodos 3 d / 7 d / 30 d / Todo, con ‹ › por periodos anteriores. Un color, el de acción (`--color-action`).
- **Prueba de redacción**: `illnessLogText.test.ts`, copia de `growthLogic.test.ts` y `recordText.test.ts`, prohíbe «fiebre», «febril», «alta», «baja», «normal», «riesgo», «preocup», «promedio», «deberías» y similares en los textos de la funcionalidad y del PDF. Revisa solo los textos de la app: «Fiebre» es un síntoma del catálogo de la spec 012 y se muestra cuando el padre lo marcó (lo anotó él, no es un juicio de la app sobre la temperatura).
