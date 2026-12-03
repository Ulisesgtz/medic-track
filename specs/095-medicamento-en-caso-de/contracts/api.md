# Contrato de la API: Medicamento «en caso de» (spec 095)

Todas las respuestas pasan por `*httpx.Responder`. Rutas nuevas en `internal/server/router.go`; ninguna bajo `/child-device`; ninguna escritura entra en `AllowedWhilePending` (spec 070). La indicación y las notas viajan **solo en el cuerpo**, nunca en la dirección ni en `error_logs`.

## Cambios en lo existente (compatibles hacia atrás)

### Crear y editar consulta

`POST /children/{childId}/consultations`, `POST /accounts/{accountId}/consultations` (lo propio) y `PUT /consultations/{consultationId}`: cada medicamento acepta

```json
{ "name": "Motrin 5 ml", "kind": "as_needed", "indication": "en caso de fiebre" }
```

- `kind` opcional: ausente = `"scheduled"` (lo de hoy, con `frequencyHours`, `durationDays`, `startTime`).
- Con `"as_needed"`: `indication` obligatoria (1–200 tras recortar); `frequencyHours`, `durationDays` y `startTime` se **ignoran** si llegan.
- Errores nuevos (400, `details` en el formato de validación actual): `indication: required | too_long`, `kind: invalid`; en el `PUT`, un medicamento existente con otro `kind` → `kind: kind_change`.
- Quitar en el `PUT` un `as_needed` con tomas registradas → 409 `medication_has_marks` (el de hoy).
- En el `PUT`, cambiar la fecha de la consulta a una **posterior** al día local (en la zona de la consulta) de alguna toma ya registrada de sus `as_needed` → 400 `consultDate: given_before_date` y no se guarda nada (la misma regla de «no antes del día de la consulta» al registrar). Una fecha igual o anterior no se rechaza.
- La regla del plan gratuito (422 `active_treatment`) no cuenta los `as_needed` (no tienen tomas por delante).

### Detalle de la consulta — `GET /consultations/{consultationId}`

Cada objeto de `medications[]` gana:

```json
{
  "kind": "as_needed",
  "indication": "en caso de fiebre",
  "frequencyHours": null,
  "durationDays": null,
  "startTime": null,
  "doses": [],
  "extendableDoses": 0,
  "extensions": [],
  "endedAt": null,
  "asNeeded": {
    "count": 3,
    "last": { "id": "uuid", "givenAt": "2026-12-03T09:10:00Z", "note": null, "recordedByName": "Luis", "canEdit": true, "mine": false, "updatedAt": null },
    "doses": [ { "…mismo objeto GivenDose…" } ]
  }
}
```

- En un `scheduled`: `kind: "scheduled"`, `indication: null`, `asNeeded: null`; todo lo demás igual que hoy.
- `asNeeded.doses` de la más reciente a la más antigua (máx. 500). `canEdit` = autor o Full.
- El listado de consultas y la búsqueda (031) no cambian de forma; `medicationCount` cuenta los dos tipos.

### Finalizar — `POST /consultations/{consultationId}/medications/{medicationId}/end`

- `as_needed`: 200 aunque no tenga tomas; idempotente si ya terminó. Nunca `nothing_to_end`.

### Recorrer — `POST …/extend`

- `as_needed` → 400 `details: not_scheduled`.

## Rutas nuevas

### Objeto `GivenDose`

```json
{ "id": "uuid", "givenAt": "2026-12-03T09:10:00Z", "note": "medio sobre", "recordedByName": "Luis", "canEdit": true, "mine": false, "updatedAt": null }
```

`mine` = la cuenta de la sesión la registró (`recorded_by_account_id`, como `takenBy.mine` de las tomas): la pantalla la compara para preguntar «¿Registrar otra?», nunca por el nombre de pila.

`note`, `recordedByName`, `updatedAt` pueden ser `null` (`recordedByName` nulo = cuenta purgada; la pantalla no dice nada).

### `POST /consultations/{consultationId}/medications/{medicationId}/given` — `seesConsultation` (Mark)
 `utcOffsetMinutes` opcional; fuera de -720..840 → 400 `utcOffsetMinutes: invalid`.
Cuerpo: `{ "givenAt": "2026-12-03T09:10:00Z", "note": "medio sobre", "utcOffsetMinutes": -360 }` (`note` opcional, 1–200).

| Respuesta | Cuándo |
|---|---|
| 201 `GivenDose` | registrada |
| 400 `givenAt: future` | posterior a ahora + 2 min |
| 400 `givenAt: before_consultation` | fecha local anterior a la de la consulta |
| 400 `note: too_long` | > 200 |
| 400 `details: not_as_needed` | el medicamento tiene horario |
| 400 `details: record_only` | consulta «solo registro» |
| 409 `medication_ended` | «Ya no se usa» |
| 422 `given_limit_exceeded` | ya tiene 500 |
| 404 | el medicamento no es de esa consulta |

### `PATCH /consultations/{consultationId}/medications/{medicationId}/given/{givenId}` — `seesConsultation`

Cuerpo: `{ "givenAt": "…", "note": "…" | null, "utcOffsetMinutes": -360 }`. 200 `GivenDose`. 403 `forbidden` si no es su autor ni Full. Mismas validaciones de hora y nota. Se permite con el medicamento finalizado.

### `DELETE …/given/{givenId}` — `seesConsultation`

204. 403 si no es su autor ni Full. Se permite con el medicamento finalizado.

### `GET /children/{childId}/as-needed` — `seesChild` · `GET /accounts/{accountId}/as-needed` — `seesPerson`

```json
{
  "items": [
    {
      "medicationId": "uuid",
      "consultationId": "uuid",
      "doctorName": "Dra. Pérez",
      "consultationDate": "2026-11-28",
      "name": "Motrin 5 ml",
      "indication": "en caso de fiebre",
      "last": { "…GivenDose…" },
      "count": 3
    }
  ]
}
```

Solo `as_needed` no finalizados de consultas no «solo registro» de esa persona; `last` puede ser `null`. Orden: `last.givenAt` desc (nulos al final), luego `consultationDate` desc, luego `created_at, id`. Sin paginación (en la práctica son pocos).
