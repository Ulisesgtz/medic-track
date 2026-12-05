# Tareas: Directorio de doctores de la familia

**Entrada**: `specs/099-directorio-doctores/` (spec.md, plan.md, research.md R1–R10, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md, referencia/)
**Pruebas**: obligatorias (Principio VI). Backend contra la base real con y sin `pool_max_conns=4`; frontend > 90 %; E2E a 390 y 1280 px en Chromium y WebKit con `scripts/e2e-local.sh`.
**Modo**: ub-mode (`.claude/skills/ub-mode/SKILL.md`): TDD, `crapper` (CRAP < 10), `dryer`, `mutator`; commits pequeños y push de la rama al avanzar.
**Mock**: construir exactamente `referencia/Directorio de doctores PediTrack.dc.html` (estados A–G; H no se hace). Archivos CRLF: editar preservando los finales de línea.

## Formato: `[ID] [P?] [Historia] Descripción`

---

## Fase 1: Configuración

- [X] T001 Escribir `backend/migrations/0045_family_doctors.sql` (sin `BEGIN;`/`COMMIT;`): tabla `family_doctors` con las columnas y CHECK de data-model.md (`name` `char_length(btrim(name)) BETWEEN 1 AND 200`, `specialty` ≤ 80, `phone1`/`phone2` ≤ 30, etiquetas ≤ 30, `phone1_label` solo con `phone1`, `phone2` solo con `phone1`, `phone2_label` solo con `phone2`, `place` ≤ 200, `address` ≤ 300, `maps_url` ≤ 500, `note` ≤ 500, `created_by_account_id` NULL, `updated_by_account_id`/`updated_at` juntos), índice `idx_family_doctors_account`; `consultations.doctor_id` y `consultation_appointments.doctor_id` `UUID NULL REFERENCES family_doctors(id) ON DELETE SET NULL` con índices parciales `WHERE doctor_id IS NOT NULL`; `go run ./cmd/migrate apply` en local y `scripts/check-migrations.sh`
- [X] T002 [P] Medir el mock (marco, tamaños y posiciones de A, B, C, D, E, F, G a 390 y 1280) y anotarlo en `specs/099-directorio-doctores/referencia/medidas.md`

---

## Fase 2: Fundamental (backend, bloquea todo)

- [X] T003 [P] `backend/internal/doctors/model.go`: `Doctor`, `Phone{Number, Label}`, `Input`, `Ref{ID, Specialty, Phone}`, `ErrDoctorNotFound`, `ErrLimit`, `MaxDoctors = 200`, `MaxPhones = 2`
- [X] T004 [P] `backend/internal/doctors/validate.go` (puro) + `validate_test.go`: recorta, vacío → nil; nombre 1–200, especialidad ≤ 80, teléfono (dígitos, espacios, `- ( ) .`, `+` inicial, 7–15 dígitos) y etiqueta ≤ 30, a lo más 2, consultorio ≤ 200, dirección ≤ 300, liga con la misma regla que `appointment.validateLocationURL` (moverla a un paquete compartido o exportarla, sin duplicar), nota ≤ 500; errores `field`/`required|too_long|invalid` que **nunca repiten el valor**
- [X] T005 [P] `backend/internal/doctors/sortkey.go` (puro) + prueba de tabla: quitar `^(dra?\.?)\s+`, `fold` (como `consultation.foldSpanish`), desempate por nombre e id; la misma tabla de casos que `frontend/src/features/doctors/sortKey.test.ts`
- [X] T006 `backend/internal/access/`: `OnDoctor(session, doctorID)` (= `onAccountQuery` sobre `family_doctors.account_id`; inexistente = None) y exportar `ConsultationLevelSQL()`/`AppointmentLevelSQL()` con la misma expresión que `onConsultationQuery`/`OnAppointment` (sin cambiar su resultado: pruebas existentes verdes) + pruebas por rol
- [X] T007 `backend/internal/doctors/link.go`: `DirectoryAccountSQL(expr)` y `ValidLinkSQL(alias)` (data-model «Reglas derivadas») + `ValidDoctorForAccount(ctx, tx, doctorID, accountID) (bool, error)` usado al escribir; pruebas: dueña, Tutor de la familia, persona que salió, dueña sin invitados que entró a otra familia
- [X] T008 `backend/internal/doctors/repository.go`: `List(owner)` (orden por `sortkey`, nombres de pila de quién agregó/editó), `Get`, `Create(owner, actor, input, linkConsultationIDs, linkAppointmentIDs)` (tx: fila de la dueña `FOR UPDATE`, tope → `ErrLimit`, insertar, ligar solo las que el actor puede cambiar —`ConsultationLevelSQL >= 2`, cita Full—, de esa familia y sin enlace válido, **sin tocar `edited_at`/`edited_by`**; devuelve los conteos ligados), `Update` (sella `updated_*`), `Delete` (real; la FK pone `NULL`); todo en `tx`
- [X] T009 `backend/internal/doctors/service.go` y `handler.go` (+ Swagger, todo por `*httpx.Responder`, cuerpo ≤ 64 KiB, campos desconocidos → 400 `invalid_request`): `GET/POST /accounts/{accountId}/doctors` (`canEdit` = Full) y `GET/PUT/DELETE /doctors/{doctorId}`; 422 `doctor_limit_exceeded`, 404 `doctor_not_found`
- [X] T010 Rutas en `backend/internal/server/router.go` (`seesAccount`/`fullAccount`; `seesDoctor`/`fullDoctor` nuevos con `access.OnDoctor`), `server.Deps.Doctors`, cableado en `backend/cmd/api/main.go`; filas por rol en `router_test.go` (dueña, Tutor, Cuidador, integrante Hijo, Tutor de familia vencida, quien salió, extraño); ninguna en `AllowedWhilePending` ni bajo `/child-device` (`childdevice_router_test.go` verde)
- [X] T011 Pruebas contra la base real en `backend/internal/doctors/*_test.go`: CRUD, orden, tope de 200 con altas simultáneas, plan gratuito puede todo, doctor de otra familia (403), `error_logs` sin nombre, teléfono, dirección ni nota (`TestErrorLogsNeverCarryTheDoctor`); con y sin `pool_max_conns=4`; `crapper`/`dryer`; cobertura > 90 %
- [X] T012 Regenerar Swagger (`go run github.com/swaggo/swag/cmd/swag init -g cmd/api/main.go -o internal/docs --pd`), `go vet ./...`, `govulncheck ./...`

**Punto de control**: commit «feat(099): directorio de doctores — backend».

---

## Fase 3: Historia 1 - Guardar a los doctores y llamarlos (P1) 🎯 MVP

**Objetivo**: lista, detalle (sin consultas todavía), formulario y «Llamar».
**Prueba independiente**: agregar un doctor, verlo en la lista y el detalle, tocar «Llamar», verlo desde otro Tutor.

- [X] T013 [P] [US1] Mover `telHref` de `frontend/src/features/childRecord/callLink.ts` a `frontend/src/shared/phone.ts` (+ prueba) y actualizar `RecordView.tsx`; sin cambio de comportamiento
- [X] T014 [P] [US1] `frontend/src/features/doctors/types.ts`, `api.ts` (+ `api.test.ts`; `DoctorsApiError` con `limit`, `validation_error`, `not_found`, `forbidden`, `offline`) y `hooks.ts` (`['doctors', ownerId]`, `['doctor', id]`, mutaciones que invalidan ambas y las consultas/citas afectadas)
- [X] T015 [P] [US1] `doctorsText.ts` (todas las frases de contracts/ui.md) + `doctorsText.test.ts` (prohíbe «mejor», «recomendad», «favorit», «estrella», «calific», «top», «debes») y `sortKey.ts` + prueba (misma tabla que T005)
- [X] T016 [P] [US1] `doctorsAccess.ts` (`ownerId = family?.ownerAccountId ?? id`, `canView`, `canEdit`) + prueba
- [X] T017 [US1] `DoctorRow.tsx` (nombre, especialidad · consultorio, «Llamar» aparte; sin teléfono, sin botón y mismo alto) y `DoctorsPage.tsx` (A, A2, A4, A5: encabezado con «← Inicio», «+ Agregar doctor» único sólido —dentro del bloque en el vacío—, conteo, buscador solo con > 8 que filtra por nombre o especialidad sin acentos, sin resultados), teléfono y web con `useIsDesktop`, cargando y error; pruebas
- [X] T018 [US1] `DoctorFormPage.tsx` en modo agregar (C, C2, C3): campos del mock, «+ Agregar otro teléfono» / «Son 2 teléfonos, el máximo.», enlace «Buscar «…» en Google Maps» (el mismo armado que `AppointmentFields`) con consultorio o dirección, `StickyActionBar` en el teléfono y botones a la derecha en web, errores debajo del campo en tinta y negrita con borde de 2 px asociados con `aria-describedby`, errores del servidor por campo, `useDiscardGuard`; pruebas
- [X] T019 [US1] `DoctorPage.tsx` (B sin las secciones de consultas y citas aún): teléfonos con etiqueta y «Llamar» cada uno, consultorio, dirección con «Abrir en Maps» (la liga o la búsqueda), nota, «Editar» de contorno; «No se encontró este doctor.» con regreso; pruebas
- [X] T020 [US1] Rutas `/doctores`, `/doctores/nuevo`, `/doctores/:doctorId` en `frontend/src/App.tsx` (dentro de `RequireSession`, `PausedAccountGate`, `AppShell`)
- [X] T021 [US1] E2E `frontend/e2e/doctores.spec.ts` (390 y 1280): vacío, agregar con dos teléfonos, orden, «Llamar» con `href="tel:…"`, otro Tutor ve la lista; correr con `scripts/e2e-local.sh e2e/doctores.spec.ts`

**Punto de control**: commit «feat(099): lista, detalle y formulario de doctores».

---

## Fase 4: Historia 2 - Elegir al doctor en consultas y citas (P1)

**Objetivo**: el combobox y el enlace al guardar.
**Prueba independiente**: anotar una consulta con un doctor elegido y otra con «Guardar en el directorio» desde el formulario.

- [X] T022 [US2] Backend `internal/consultation`: `doctorId?` en crear (de un hijo y propia) y en `PUT /consultations/{id}`; se guarda solo si `doctors.ValidDoctorForAccount` en la misma transacción, si no `NULL` sin error; el `PUT` sin `doctorId` = `NULL`; pruebas (válido, de otra familia, quitado, propio)
- [X] T023 [US2] Backend `internal/appointment`: `doctorId?` en los tres `POST` y en `PATCH` (ausente = conserva, `null` = quita); misma regla; pruebas; Swagger regenerado
- [ ] T024 [P] [US2] `frontend/src/shared/ui/Combobox.tsx` (+ pruebas): ARIA 1.2 (combobox, listbox, `aria-activedescendant`), flechas, Enter, Escape, primera opción resaltada, texto libre siempre, opciones con nombre y especialidad, estilo del mock D
- [ ] T025 [US2] `features/doctors/DoctorField.tsx`: el combobox sobre `useDoctors`, filtrado con `fold` por nombre o especialidad, pastilla con «Cambiar» (D2), bloque D1 sin coincidencias con «Guardar en el directorio» (solo `canEdit`); `SaveToDirectoryDialog.tsx` (D1b: hoja en teléfono, diálogo en web, nombre/especialidad/teléfono, «Ahora no»/«Guardar») que crea y deja elegido sin navegar; pruebas
- [ ] T026 [US2] Integrar `DoctorField` en `features/consultations/ConsultationForm.tsx` (crear y editar; `doctorName` + `doctorId`; el OCR sigue llenando texto libre; se manda `doctorId` en `api.ts`) y en `features/appointments/AppointmentFields.tsx` (D3: elegir no llena el lugar); pruebas existentes verdes y nuevas
- [ ] T027 [US2] E2E en `doctores.spec.ts`: sugerencias con «Dra», elegir, guardar; nombre nuevo → «Guardar en el directorio» sin perder síntomas; cita con doctor elegido

**Punto de control**: commit «feat(099): elegir al doctor en consultas y citas».

---

## Fase 5: Historia 3 - El doctor en la consulta, en la cita y su historial (P2)

- [X] T028 [US3] Backend: `doctor: DoctorRef | null` (solo con `ValidLinkSQL`) en el listado, el detalle, el historial/búsqueda de consultas (de un hijo y propias) y en las respuestas de cita; pruebas (enlace válido, de otra familia tras salir = null, quitado = null)
- [X] T029 [US3] Backend: `GET /doctors/{doctorId}` agrega `upcomingAppointments` (programadas, por venir, orden por fecha) y `consultations` (orden por fecha desc) **filtradas por `ConsultationLevelSQL`/`AppointmentLevelSQL` ≥ 1 del actor** y con enlace válido; sujeto `{childId, name}` o `{own: true}` y síntomas; pruebas con un Tutor y una consulta propia privada de la dueña (SC-006)
- [ ] T030 [US3] `features/doctors/DoctorLink.tsx` (E, E1, E2): enlace de 44 px al detalle + «Llamar» si hay teléfono; texto simple sin enlace y «Guardar en el directorio» (solo `canEdit`) que crea y liga esta consulta o cita (`linkConsultationIds`/`linkAppointmentIds`); integrarlo en `ConsultationDetailPage.tsx` y `AppointmentCard.tsx`; pruebas
- [ ] T031 [US3] `DoctorPage.tsx`: secciones «Próximas citas» y «Consultas con este doctor» con conteo, filas compactas del detalle del hijo (chip del sujeto, «Tuya», síntomas), vacío con línea punteada; tocar una abre su detalle; pruebas
- [ ] T032 [US3] E2E: el nombre en la consulta abre al doctor; su detalle lista la consulta; una consulta escrita a mano es texto

**Punto de control**: commit «feat(099): el doctor en la consulta, la cita y su historial».

---

## Fase 6: Historia 4 - Agregar desde tus consultas (P2)

- [ ] T033 [US4] Backend `internal/doctors/names.go`: `UnlinkedNames(owner, actor)` (R8: consultas que el actor puede ver, de la familia, sin enlace válido, `btrim` exacto, sin vacíos, sin los que ya son nombre exacto de un doctor; `{name, count, lastDate, consultationIds}`) y `GET /accounts/{accountId}/doctors/unlinked-names` (`fullAccount`) + fila en `router_test.go`; pruebas («Dr Pérez» ≠ «Dr. Perez», consulta privada de la dueña no sale para un Tutor)
- [ ] T034 [US4] `ImportNamesPage.tsx` (F, `/doctores/desde-consultas`): texto fijo, conteo, filas con «N consultas · última el …» y «Agregar» de contorno que abre el formulario con el nombre en el estado del router; enlace «Agregar desde tus consultas · N nombres» en la lista (solo `canEdit` y con nombres) y en el vacío; pruebas
- [ ] T035 [US4] `DoctorFormPage.tsx` con `state.fromNames`: casilla **desmarcada** «Ligar las N consultas con este nombre»; marcada manda `linkConsultationIds`; pruebas
- [ ] T036 [US4] E2E: dos filas para «Dr Pérez»/«Dr. Perez»; agregar con la casilla → salen en el detalle; sin la casilla → siguen como texto

**Punto de control**: commit «feat(099): agregar desde tus consultas».

---

## Fase 7: Historia 5 - Corregir y quitar (P3)

- [ ] T037 [US5] `DoctorFormPage.tsx` en modo editar (`/doctores/:doctorId/editar`, C3 con los datos) y «Quitar del directorio» en `DoctorPage.tsx` (botón de texto, B2: hoja en teléfono, diálogo en web con `ConfirmDialog`, conteos de la lista visible, «Quitar del directorio» sólido y «Cancelar»); vuelve a la lista e invalida consultas y citas; pruebas
- [ ] T038 [US5] E2E: editar el consultorio; quitar un doctor ligado → la consulta conserva el nombre como texto

---

## Fase 8: Historia 6 - Quién puede y entradas (P2)

- [ ] T039 [US6] Vista de Cuidador (A3 y B sin acciones, la nota fija, sin enlace a F ni «Guardar en el directorio»); un Tutor de familia vencida igual; pruebas
- [ ] T040 [US6] `DoctorsEntry` en `features/home/MoreLinks.tsx` («Doctores · N doctores guardados», después de «Familia») y «Doctores» en `features/home/ChildrenSidebar.tsx` (grupo Familia, debajo de «Botiquín», marcado en `/doctores…`); nunca en el teléfono del hijo; pruebas
- [ ] T041 [US6] E2E: Cuidador ve y llama sin acciones; el servidor rechaza su `POST` (403)

---

## Fase 9: Pulido y transversales

- [X] T042 [P] Purga (`backend/internal/accountdeletion/purge.go`): `doctor_id = NULL` en consultas y citas de otras cuentas ligadas a doctores de la cuenta purgada, `DELETE FROM family_doctors WHERE account_id`, `created_by`/`updated_by` a `NULL` en lo que escribió en el directorio de otra; `TestPurge_KnowsEveryTable` verde + prueba
- [ ] T043 [P] Exportación (`backend/internal/dataexport/collect.go`): `doctores` (fuera de `ChildrenOnly`) en `datos.json` y `doctores.csv`; prueba
- [ ] T044 [P] Unión de hijos (`backend/internal/childmerge/`): `doctor_id = NULL` en consultas y citas movidas cuyo doctor no es de la familia destino; pruebas de inventario verdes + prueba
- [ ] T045 [P] Sin conexión: raíces `doctors` y `doctor` en `frontend/src/shared/offline/persistPolicy.ts`; agregar/editar/quitar con `OfflineError` dicen «… necesita conexión.»; E2E en `sin-conexion.spec.ts` (la lista se ve sin red)
- [ ] T046 Medir la app contra el mock a 390 y 1280 (sección por sección, T002) y completar `referencia/desviaciones.md`; preguntar al dueño la desviación 1 (estilo de errores)
- [ ] T047 E2E completas con `scripts/e2e-local.sh` en Chromium y `E2E_PROJECT=webkit`; `go test ./... -cover` y `npx vitest run --coverage` > 90 %; `mutator` sobre `validate.go`, `sortkey.go` y `link.go`
- [ ] T048 Documentación: entrada de la spec 099 en `CLAUDE.md` («Current features»), `backend/CLAUDE.md` (`internal/doctors`, migración `0045`) y `frontend/CLAUDE.md` (`features/doctors`, `shared/ui/Combobox`, `shared/phone`); a `BACKLOG.md` lo que quedó fuera (directorio público, juntar nombres parecidos, horarios, B2B2C) y quitar «Directorio de doctores» de pendientes; pendiente del dueño: aviso de privacidad (datos de contacto de terceros)

**Punto de control**: commit «feat(099): pulido» y PR a `develop`.

---

## Dependencias

- Fase 1 → Fase 2 → todas las historias.
- US1 (Fase 3) es el MVP y la base del frontend de las demás.
- US2 (Fase 4) necesita US1 (hooks y diálogo de alta). US3 necesita US2 (enlaces guardados). US4 necesita US1 y el `Create` con enlaces (T008). US5 necesita US1. US6 necesita US1.
- Fase 9 al final; T042–T045 en paralelo.

## Paralelo

- Fase 2: T003, T004, T005 juntos; luego T006 y T007; luego T008–T012.
- Fase 3: T013–T016 juntos; luego T017–T021.
- Fase 4: T024 en paralelo con T022–T023.
- Fase 9: T042, T043, T044, T045 juntos.

## Estrategia

1. MVP = Fases 1–3 (el directorio sirve para guardar y llamar).
2. Luego US2 y US3 (el valor de ligar), US4 (aprovechar lo escrito), US5 y US6.
3. Un PR a `develop` al final, con las E2E corridas en local antes de cada push.
