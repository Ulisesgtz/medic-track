# Contrato del API: «Tomada» al tocar el aviso

Ambas rutas son **públicas** (sin sesión), van detrás del **límite estricto** (`RATE_LIMIT_STRICT_PER_MINUTE`, 20/min por
dirección) y escriben con `*httpx.Responder`. El token **solo viaja en el cuerpo**. Un token inválido o vencido responde
`403 invalid_action_token` **sin** escribir en `error_logs` (como hoy).

## `POST /reminders/actions/status` (nuevo)

Cuerpo: `{ "token": "<actionToken>" }` (máx. 4 KiB).

`200`:
```json
{ "status": "due", "kind": "medication", "scheduledAt": "2026-12-01T14:00:00Z", "takenBy": null, "mine": false }
```
```json
{ "status": "taken", "kind": "supplement", "scheduledAt": "2026-12-01T14:00:00Z",
  "takenBy": { "name": "Luis", "at": "2026-12-01T14:01:00Z" }, "mine": false }
```

Errores: `400 invalid_body` (falta o malformado), `403 invalid_action_token` (firma, vencido o el dispositivo ya no existe o
perdió el acceso a la toma).

## `POST /reminders/actions/taken` (cambia la respuesta)

Cuerpo: igual que hoy (`{ "token": "…" }`).

- **Antes**: `204` sin cuerpo.
- **Ahora**: `200` con el mismo cuerpo que `status`, ya con la marca (`status: "taken"`). Si ya estaba marcada por otra persona,
  `200` con su `takenBy` y `mine: false` (la primera marca gana, nada se duplica).
- **Nuevo**: `409 dose_not_markable` si la toma está **cancelada** (tratamiento finalizado, spec 016). Una toma `unregistered` sí
  se marca (spec 013).

El service worker solo mira `ok`, así que el botón «Tomada» del aviso no cambia.
