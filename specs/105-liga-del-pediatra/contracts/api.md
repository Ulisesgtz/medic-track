# Contrato del API: Liga de solo lectura para el pediatra

Todas las respuestas salen por `*httpx.Responder`. Ningún texto de salud ni el identificador de la liga viajan en la
dirección. Paquete nuevo `backend/internal/doctorlink`; rutas registradas en `backend/internal/server/router.go`.

## Administración (sesión de Clerk, solo Tutores; crear con `fullChild`, listar y cortar con «dueño o Tutor activo, sin importar el plan», FR-024)

### `POST /children/{childId}/doctor-links`

Cuerpo:

```json
{ "sections": ["consultations", "record", "vaccinations", "growth"], "validity": "7d", "note": "Dra. López" }
```

- `sections`: 1–4 valores de la lista cerrada, sin repetidos.
- `validity`: `"24h" | "7d" | "30d"`.
- `note`: opcional, ≤ 60 caracteres después de recortar; vacía = `null`.

`201`:

```json
{
  "link": { "id": "…", "sections": ["…"], "note": "Dra. López", "createdAt": "…", "expiresAt": "…",
            "createdBy": { "firstName": "Ana" }, "lastOpenedAt": null, "revokedAt": null },
  "token": "<43 caracteres base64url>"
}
```

El `token` sale **solo aquí** y una vez; la app arma `/medico#<token>`.

Errores: `400 invalid_sections | invalid_validity | invalid_note`; `403` (Cuidador, Hijo, sin acceso); `404` hijo no
existe; `409 doctor_link_limit` (5 vigentes); `422 freemium_consultation_limit_exceeded` con `reason: "doctor_link"`.

### `GET /children/{childId}/doctor-links`

`200`:

```json
{ "active": [ { …link } ], "previous": [ { …link, "endedAt": "…", "endReason": "revoked" | "expired" } ] }
```

Funciona en cualquier plan (FR-024). `createdBy` es `null` si esa cuenta ya no existe («Alguien de la familia»).

### `POST /children/{childId}/doctor-links/{linkId}/revoke`

`200` `{ "link": { …link, "revokedAt": "…" } }`. Idempotente: cortar una ya cortada devuelve la misma. Cortar una vencida →
`409 doctor_link_ended`. `404` si la liga no es de ese hijo. Cualquier plan.

## Vista del médico (pública, sin sesión, limitador estricto)

### `POST /doctor-links/view`

Cuerpo: `{ "token": "<43 caracteres>" }`.

Cabeceras de respuesta: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`.

`200` (solo las claves de las secciones elegidas aparecen; las demás **no existen** en el JSON):

```json
{
  "child": { "firstName": "Mateo", "lastName": "Pérez", "birthDate": "2021-03-14" },
  "viewedAt": "2026-12-09T23:40:00Z",
  "expiresAt": "2026-12-16T17:00:00Z",
  "sections": ["consultations", "record"],
  "consultations": [
    { "date": "2026-11-28", "doctorName": "Dra. López", "symptoms": ["Fiebre"], "notes": "Fiebre por las noches.",
      "recordOnly": false,
      "medications": [
        { "name": "Paracetamol", "kind": "scheduled", "indication": null, "frequencyHours": 8, "durationDays": 3,
          "startTime": "08:00", "endedOn": "2026-12-01" } ] }
  ],
  "record": {
    "bloodType": "O+",
    "allergies": [ { "name": "Penicilina", "kind": "medication", "note": "ronchas" } ],
    "conditions": [ { "name": "Asma", "note": null } ],
    "pediatrician": { "name": "Dr. Ruiz", "phone": "3312345678", "office": null } }
}
```

Este ejemplo es de una liga con solo «consultas» y «ficha»: `vaccinations` y `growth` **no existen** en el JSON. Si se
eligen, son `"vaccinations": [ { "name", "doseNumber", "appliedOn", "lot", "place", "notes" } ]` y
`"growth": [ { "measuredOn", "weightKg", "heightCm", "note" } ]`. Una sección elegida y sin datos va como `[]`. Los campos
son los de `ViewConsultation`, `ViewMedication`, `ViewRecord`, `ViewVaccination` y `ViewMeasurement` en
`backend/internal/doctorlink/view.go`. **Ningún** campo de fotos, tomas, quién marcó, familia, plan ni nota de la liga.

Errores: **toda** falla → `404 {"error":"link_unavailable"}` sin escribir en `error_logs` (forma inválida, no existe,
cortada, vencida, hijo oculto, cuenta en eliminación, familia sin plan). `429` del limitador estricto.

## Cambios a lo existente

- `internal/securetoken` (nuevo): `NewToken`, `Hash`, `ParseToken` movidos desde `internal/childdevice/token.go`.
- `consultation`: constante `PlanLimitDoctorLink = "doctor_link"` junto a `PlanLimitPDFExport`.
- `accountdeletion/purge.go`: `doctor_links` en el orden de borrado si la lista lo exige (research R9).
