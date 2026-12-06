# Contrato de API: Directorio de doctores

Todas las rutas detrás de `RequireSession` y `RequireNotPending` (ninguna en `AllowedWhilePending`, ninguna bajo `/child-device`).
Respuestas con `*httpx.Responder`. **Sin plan.** Los textos solo viajan en cuerpos.

## Tipos

```jsonc
// Doctor
{
  "id": "uuid",
  "name": "Dra. Laura Méndez",
  "specialty": "Pediatra" | null,
  "phones": [ { "number": "33 1234 5678", "label": "Consultorio" | null } ],   // 0, 1 o 2
  "place": "Hospital Ángeles" | null,
  "address": "Av. Patria 1555, Zapopan, Jal." | null,
  "mapsUrl": "https://maps.app.goo.gl/…" | null,
  "note": "…" | null,
  "createdBy": "Ana" | null, "createdAt": "RFC3339",
  "updatedBy": "Luis" | null, "updatedAt": "RFC3339" | null
}

// DoctorInput (crear y editar: el doctor entero)
{
  "name": "…", "specialty": "…", "phones": [{ "number": "…", "label": "…" }],
  "place": "…", "address": "…", "mapsUrl": "…", "note": "…"
}

// DoctorRef (en consultas y citas, solo con un enlace válido)
{ "id": "uuid", "specialty": "Pediatra" | null, "phone": "33 1234 5678" | null }
```

## Rutas nuevas

| Método y ruta | Guarda | Respuesta |
|---|---|---|
| `GET /accounts/{accountId}/doctors` | `seesAccount` (Mark) | `200 {doctors: Doctor[], canEdit: bool}` en orden alfabético (R7) |
| `POST /accounts/{accountId}/doctors` | `fullAccount` | `201 Doctor`. Cuerpo: `DoctorInput` + `linkConsultationIds?: uuid[]` (≤ 500) + `linkAppointmentIds?: uuid[]` (≤ 50). Liga solo las que el actor puede cambiar, de esta familia y sin enlace válido; responde `linked: {consultations: n, appointments: n}` |
| `GET /accounts/{accountId}/doctors/unlinked-names` | `fullAccount` | `200 {names: [{name, count, lastDate, consultationIds}]}` (R8), orden por `lastDate` desc |
| `GET /doctors/{doctorId}` | `seesDoctor` (Mark) | `200 {doctor: Doctor, canEdit, upcomingAppointments: [...], consultations: [...]}` — solo lo que quien mira puede abrir (R3). Cita: `{id, scheduledAt, subject: {childId, name} \| {own: true}, note}`; consulta: `{id, consultDate, subject, symptoms: string[]}` |
| `PUT /doctors/{doctorId}` | `fullDoctor` | `200 Doctor` |
| `DELETE /doctors/{doctorId}` | `fullDoctor` | `204`; los enlaces pasan a `NULL`, los nombres quedan |

`access.OnDoctor(session, doctorId)` = `OnAccount` sobre `family_doctors.account_id`; un doctor inexistente o de otra familia es
`None` (el mismo 403 que un recurso ajeno).

## Errores

| Estado | `error` | Cuándo |
|---|---|---|
| 400 | `validation_error` | `details[{field, message}]` con `field` = `name`, `specialty`, `phones[0].number`, `phones[1].label`, `place`, `address`, `mapsUrl`, `note`, `phones` (más de 2); `message` es un código fijo (`required`, `too_long`, `invalid`), **nunca el valor** |
| 400 | `invalid_request` | cuerpo ilegible o campos desconocidos |
| 404 | `doctor_not_found` | id mal formado o doctor quitado entre la guarda y la consulta |
| 422 | `doctor_limit_exceeded` | 200 doctores en la familia |

## Cambios a rutas existentes (compatibles hacia atrás)

- `POST /children/{childId}/consultations`, `POST /accounts/{accountId}/consultations` y `PUT /consultations/{consultationId}`:
  `doctorId?: uuid | null` opcional. Se guarda solo si es un enlace válido en ese momento; si no, `NULL` sin error. En el `PUT`,
  ausente = `NULL` (el `PUT` manda la consulta entera; el formulario de edición siempre lo manda).
- Listado y detalle de consultas (de un hijo, propias, historial, búsqueda): `doctor: DoctorRef | null` junto a `doctorName`.
- `POST /consultations/{consultationId}/appointments`, `POST /children/{childId}/appointments`,
  `POST /accounts/{accountId}/appointments`: `doctorId?`. `PATCH /appointments/{appointmentId}`: `doctorId` ausente = conserva,
  `null` = quita, uuid = cambia. Respuestas de cita: `doctor: DoctorRef | null`.
- `GET /accounts/me`: sin cambios (el frontend ya sabe la cuenta dueña por `family.ownerAccountId`).
- `POST /accounts/{accountId}/data-export`: el ZIP gana `doctores.csv` y `doctores` en `datos.json`.
