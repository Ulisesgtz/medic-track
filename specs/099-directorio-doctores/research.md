# Investigación: Directorio de doctores de la familia

Basado en la lectura del código del 2026-12-04 (botiquín, consultas, citas, `access`, purga, unión de hijos, exportación, sin conexión).

## R1. De quién es el directorio

- **Decisión**: de la **cuenta dueña de la familia** (`family_doctors.account_id`), igual que `medicine_cabinet_items`. Las rutas
  llevan `{accountId}` = la dueña y usan `access.OnAccount`: dueña = Full; Tutor con la dueña en `paid` = Full; Tutor de familia
  vencida y Cuidador = Mark; integrante Hijo y sin membresía = None. El frontend toma la cuenta como el botiquín
  (`family.ownerAccountId` de `/accounts/me`, o la propia).
- **Por qué**: es la decisión del dueño («como el botiquín») y la regla ya resuelve roles, plan vencido y cuenta en pausa.
- **Alternativas**: un directorio por persona (descartado por el dueño); copiar los doctores al aceptar una invitación (duplica).

## R2. Cómo se liga una consulta o una cita

- **Decisión**: columna `doctor_id UUID NULL REFERENCES family_doctors(id) ON DELETE SET NULL` en `consultations` y en
  `consultation_appointments`. **`doctor_name` se sigue guardando** (es el registro; FR-008) y nunca se reescribe al editar al doctor.
- **Validez derivada**: el enlace solo **cuenta** si `doctor.account_id` = la «cuenta del directorio» de la consulta
  (`directoryAccountSQL(k.account_id)`: la dueña de la familia en la que esa cuenta es integrante activa, si no ella misma). Se
  evalúa en cada lectura (consulta, cita, detalle del doctor, F). Así, cuando alguien sale de una familia, cuando una dueña sin
  invitados entra a otra (spec 096) o cuando una unión de hijos mueve consultas, **nada muestra un doctor ajeno** aunque la columna
  aún apunte, sin tocar `family.Leave`/`RemoveMember`.
- **Al escribir**: crear/editar consulta o cita con `doctorId` guarda el id **solo si es válido** en ese momento (en la misma
  transacción); si no, guarda `NULL` y el nombre escrito (spec: sin error para el padre).
- **Unión de hijos (spec 074)**: además, `childmerge` pone `doctor_id = NULL` en las consultas y citas que mueve cuando el doctor no
  es de la familia destino (limpieza explícita; las pruebas de inventario lo piden).
- **Alternativas**: limpiar en `Leave`/`RemoveMember`/purga de familia (más puntos que mantener y una vuelta a la familia no
  recuperaría el enlace); un `doctor_id` sin `doctor_name` (perdería el registro al quitar al doctor).

## R3. El detalle del doctor solo lista lo que quien mira puede abrir

- **Decisión**: exportar de `access` la misma expresión que usa `onConsultationQuery` como `ConsultationLevelSQL()` (y la de la
  cita, `AppointmentLevelSQL()`), sobre los alias `a` (actor), `k`, `ch`, `owner`, `m`, y filtrar `>= 1` en las consultas y citas
  ligadas. Los conteos del diálogo de quitar (B2) son los de esa misma lista.
- **Por qué**: una sola regla; una consulta propia privada de la dueña (spec 058) no aparece para un Tutor (SC-006).

## R4. Rutas y guardas

- `GET/POST /accounts/{accountId}/doctors` (`seesAccount`/`fullAccount`), `GET /accounts/{accountId}/doctors/unlinked-names`
  (`fullAccount`: solo quien puede agregar ve F), `GET/PUT/DELETE /doctors/{doctorId}` con una guarda nueva
  `access.OnDoctor` = `OnAccount` de `family_doctors.account_id` (`seesDoctor` Mark para `GET`, `fullDoctor` Full para el resto).
- `POST /accounts/{accountId}/doctors` acepta `linkConsultationIds` y `linkAppointmentIds` opcionales (F con la casilla, y
  «Guardar en el directorio» del detalle de una consulta o una cita, E1): el servidor liga **solo** las que el actor puede cambiar
  (`fullConsultation`/Full sobre la cita), son de esa familia y siguen sin enlace; las demás se ignoran sin error.
- Ninguna ruta bajo `/child-device` ni en `AllowedWhilePending` (una cuenta en pausa no cambia ni lee el directorio; se descarga en
  «Descargar todos mis datos»).
- **Sin plan** (decisión del dueño). Tope `MaxDoctors = 200` con la fila de la dueña `FOR UPDATE` → 422 `doctor_limit_exceeded`.

## R5. Ligar no es editar la consulta

- **Decisión**: el `UPDATE … SET doctor_id` desde «Guardar en el directorio» o desde F **no** toca `edited_at`/`edited_by` ni la
  versión de la edición (spec 051), así no provoca un `edit_conflict` a quien está editando la consulta en otro teléfono. Cambiar
  el doctor **desde «Editar consulta»** sí es una edición normal (va en el `PUT` completo).

## R6. Validación

- Nombre 1–200 (trim; el mismo tope que `consultation_appointments.doctor_name`), especialidad ≤ 80, consultorio ≤ 200,
  dirección ≤ 300, liga ≤ 500 con `validateLocationURL` de citas (https, host, sin usuario: se mueve a un lugar compartido o se
  reutiliza), nota ≤ 500, teléfono: dígitos, espacios, `- ( ) .` y un `+` inicial, 7–15 dígitos; etiqueta ≤ 30. Errores por campo
  (`name`, `phones[1].number`) **sin repetir el valor**. Igual que la ficha (`childrecord`): pura y probada aparte.
- Consultas: hoy `doctor_name` no tiene tope ni `TrimSpace`; no se cambia en esta spec (fuera de alcance), pero el combobox manda
  el nombre ya recortado.

## R7. Orden y búsqueda

- **Decisión**: el orden se hace en el servidor y en el teléfono con la misma clave: quitar un título inicial
  `^(dra?\.?)\s+` (sin distinguir mayúsculas), luego `fold` (minúsculas, sin acentos); desempate por el nombre completo y el id. Se
  prueba igual en Go y TS (mismos casos en una tabla, como `foldSpanish`/`sqlFold`).
- La búsqueda de la lista (A4) y las sugerencias del combobox filtran en el teléfono por nombre o especialidad con `fold`.

## R8. «Agregar desde tus consultas» (F)

- `unlinked-names`: de las consultas **que el actor puede ver** (R3) de la familia con enlace no válido o nulo, agrupa por
  `btrim(doctor_name)` exacto (sin `lower` ni acentos: «Dr Pérez» ≠ «Dr. Perez»), excluye los textos que ya son exactamente el
  nombre de un doctor del directorio, y devuelve `{name, count, lastDate, consultationIds}`. Nombres vacíos se omiten.
- Solo consultas (no citas), como dice el mock.

## R9. Frontend

- **Combobox** nuevo `shared/ui/Combobox.tsx` (no existía): patrón ARIA 1.2 «combobox con lista» (`role="combobox"`,
  `aria-expanded`, `aria-controls`, `aria-activedescendant`, opciones `role="option"`), flechas, Enter, Escape; texto libre siempre
  permitido. Se integra con React Hook Form (`doctorName` + `doctorId` ocultos). El OCR que hoy llena `doctorName` sigue igual y
  deja el campo en texto libre.
- **«Llamar»**: `telHref` de `features/childRecord/callLink.ts` se mueve a `shared/phone.ts` y lo usan la ficha y el directorio.
- **Entradas**: el mock supuso una fila «Botiquín» en «Lo demás», que no existe (el botiquín entra por «Checa tus medicamentos»).
  La fila «Doctores · N doctores guardados» va en `MoreLinks.tsx` (después de «Familia») y en la barra lateral debajo de
  «Botiquín». Desviación anotada.
- **Sin conexión**: raíces `doctors` y `doctor` en `PERSISTED_ROOTS`; agregar/editar/quitar dicen que necesitan conexión.
- **Errores de campo**: el mock usa tinta y negrita con borde de 2 px, sin rojo; el sistema tiene dos rojos (`--color-error` en la
  ficha y `text-red-700` en citas/botiquín). Se construye como el mock y se pide al dueño una sola regla (desviación 1).

## R10. Purga, exportación y unión

- **Purga** (`accountdeletion/purge.go`): antes de `accounts`, `UPDATE consultations/consultation_appointments SET doctor_id = NULL`
  donde el doctor es de la cuenta purgada (otras cuentas pudieron ligar a la familia), luego `DELETE FROM family_doctors WHERE
  account_id = $1`; `created_by`/`updated_by` nulables para lo que la cuenta purgada escribió en el directorio de otra.
  `TestPurge_KnowsEveryTable` lo vigila.
- **Exportación** (`dataexport/collect.go`): `doctores` (sin `!scope.ChildrenOnly`, como el botiquín) y la columna `doctor` en las
  consultas exportadas no cambia (ya va el nombre).
- **Unión** (`childmerge`): R2; las pruebas de inventario se actualizan si piden la columna.
