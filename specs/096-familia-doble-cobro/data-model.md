# Modelo de datos: spec 096

**Sin migración.** No hay tablas ni columnas nuevas. Se usan las que ya existen:

| Tabla | Uso en esta spec |
|---|---|
| `accounts` | Se bloquean juntas la cuenta de la dueña que invita y la de la persona que acepta (`ORDER BY id FOR UPDATE`, research R3). `plan` y `plan_source` se leen por las rutas de siempre. |
| `family_members` | Regla nueva: la persona que acepta no puede tener filas `status = 'active'` con `family_account_id` = ella misma. El índice `uq_family_members_active_person` sigue siendo la red de seguridad (un `23505` se responde 409 `already_in_family`). |
| `family_invitations` | Regla nueva: la persona que acepta no puede tener filas `status = 'pending'` y `expires_at >= now()` con `family_account_id` = ella misma. |
| `subscriptions` | Solo lectura desde el frontend con la ruta existente (`GET /accounts/{id}/subscription`). Cancelar usa la ruta existente. |

## Reglas derivadas (sin columna)

- **Tiene invitados** (`ownerHasGuests`) = `EXISTS` integrante activo **o** invitación pendiente vigente en su familia.
- **Renovación activa** (frontend) = `subscription.status ∈ {active, grace}` y `subscription.renews = true`.
- **Plan dado a mano** (frontend) = `account.plan = 'paid'` y sin suscripción abierta.
