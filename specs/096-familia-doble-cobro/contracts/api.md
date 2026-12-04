# Contrato de la API: spec 096

Todas las respuestas pasan por `*httpx.Responder`. Sin rutas nuevas.

## `POST /family/invitations/preview` (sesión obligatoria; cambio compatible)

Gana un campo:

```json
{ "...lo de hoy...": "...", "ownerHasGuests": false }
```

- `ownerHasGuests`: `true` si la persona con sesión tiene cuenta y es dueña de una familia con al menos un integrante activo o una invitación pendiente vigente. `false` sin cuenta o si `emailMatches` es `false` (nunca dice nada de otra cuenta).
- No trae nada del plan (research R1).

## `POST /family/invitations/accept` (cambio de comportamiento)

| Respuesta | Cuándo |
|---|---|
| 200 (como hoy) | aceptada |
| **409 `owner_has_guests`** (nuevo) | la persona es dueña de una familia con integrantes activos o invitaciones pendientes vigentes; no se crea membresía y la invitación sigue pendiente |
| 409 `already_in_family` | ya es integrante activa de otra familia; **también** cuando dos aceptaciones simultáneas chocan (antes 500) |
| resto | sin cambio (403 `email_mismatch`, 404, 422 del plan) |

El 409 `owner_has_guests` es una respuesta esperada (como los 409 de hoy), no una falla del servidor.

## `POST /family/invitations` (crear; cambio de comportamiento)

- Dentro de la transacción, tras bloquear la cuenta dueña: si esa cuenta ya es integrante activa de otra familia → 409 `already_in_family` y no se crea la invitación (research R3). Sin cambios para el caso normal.

## Rutas que se reutilizan sin cambio

- `GET /accounts/{accountId}/subscription` — el frontend lee `subscription.status`, `renews`, `nextRenewalAt`, `paidThrough`.
- `POST /accounts/{accountId}/subscription/cancel` — «Cancelar mi renovación» (mismas reglas que Planes; 502 si falla el proveedor, sin cambios).
