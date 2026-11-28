# Contrato de la API: Bitácora (spec 082)

Todas las respuestas pasan por `*httpx.Responder`. Las rutas del hijo se registran en `internal/server/router.go` con `seesChild`; las del titular con `seesPerson` (lectura) y `fullPerson` (escritura). Ninguna bajo `/child-device`. Ninguna escritura entra en `AllowedWhilePending`.

`{base}` es `/children/{childId}` o `/accounts/{accountId}` (lo propio).

## Objeto `IllnessLogEntry`

```json
{
  "id": "uuid",
  "recordedAt": "2026-12-03T09:10:00Z",
  "utcOffsetMinutes": -360,
  "temperature": 38.5,
  "measureSite": "axillary",
  "symptoms": [{ "code": "cough", "name": "Tos" }],
  "note": "vomitó una vez",
  "consultation": { "id": "uuid", "doctorName": "Dra. Pérez", "date": "2026-12-02" },
  "createdByName": "Ana",
  "createdAt": "…",
  "correctedByName": "Luis",
  "correctedAt": "…",
  "version": 2,
  "canEdit": true
}
```

`temperature`, `measureSite`, `note`, `consultation`, `createdByName`, `correctedByName`, `correctedAt` pueden ser `null`; `symptoms` puede ser `[]`.

## `GET {base}/illness-log?before=&limit=&consultationId=`

Lista de la más reciente a la más antigua. `limit` 1–100 (50 por omisión); `before` es el `nextCursor` anterior. `consultationId` filtra las ligadas a esa consulta (debe ser de la misma persona; si no, lista vacía). **Cualquier plan.**

`200 { "entries": [IllnessLogEntry], "nextCursor": "string|null", "total": 12 }`

## `POST {base}/illness-log`

```json
{ "recordedAt": "…", "utcOffsetMinutes": -360, "temperature": 38.5, "measureSite": "axillary",
  "symptomCodes": ["cough"], "note": "…", "consultationId": null }
```

`201 IllnessLogEntry`. **Cualquier plan.**

## `PUT {base}/illness-log/{entryId}`

El mismo cuerpo que el `POST` más `"expectedVersion": 1`. Reemplaza la anotación entera. Sin cambios: `200` con la misma `version`, sin sello de corrección.

## `DELETE {base}/illness-log/{entryId}`

Cuerpo `{ "expectedVersion": 2 }`. `204`.

## `GET {base}/illness-log/chart?from=&to=`

`from`/`to` en RFC 3339 (el periodo visible); máximo 400 días. **Plan completo** (hijo: el de la cuenta dueña; titular: `PersonalPlanSQL`).

`200 { "points": [{ "id": "uuid", "recordedAt": "…", "utcOffsetMinutes": -360, "temperature": 38.5, "measureSite": "axillary" }], "first": "…|null", "last": "…|null" }`

`first`/`last` son el instante de la primera y la última temperatura del sujeto (para «Todo» y para saber si hay periodos anteriores).

## Errores

| Estado | `error` | Cuándo |
|---|---|---|
| 400 | `validation` con `fields` | `recordedAt` futuro o antes del nacimiento (`recordedAt: future` / `before_birth`), `temperature: out_of_range`, `measureSite: invalid` o sin temperatura, `note: too_long`, `entry: empty` (nada anotado), `symptomCodes: invalid`, `consultationId: invalid` (no es de la misma persona) |
| 403 | `illness_log_forbidden` | corregir o borrar una anotación ajena sin nivel Full |
| 404 | `not_found` | anotación inexistente o de otro sujeto (mismo 404 que un id mal escrito) |
| 409 | `illness_log_conflict` con `currentVersion` | `expectedVersion` distinta |
| 409 | `account_deletion_pending` | cuenta en pausa (spec 070) |
| 422 | `freemium_consultation_limit_exceeded`, `reason: "illness_chart"` | gráfica sin plan, **sin datos** |
| 422 | `illness_log_limit_exceeded` | 5000 anotaciones del sujeto |

## Cambios a endpoints existentes

- `POST /children/{childId}/export` y `POST /accounts/{accountId}/export` (spec 050): `sections.illnessLog: boolean`; la respuesta agrega `illnessLog: [IllnessLogEntry]` del periodo (sin `canEdit`).
- `POST /family/merges/preview` (spec 074): conteo `illnessLogEntries` por pareja.
- `POST /accounts/{id}/data-export` y `POST /family/children-export` (spec 070): archivos `bitacora.csv` y `bitacora_sintomas.csv` y su sección en `datos.json`.
