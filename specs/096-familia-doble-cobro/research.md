# Investigación: Aceptar una invitación sin doble cobro ni invitados sin aviso (spec 096)

Mapa del código hecho el 2026-12-04 (lectura de `internal/family`, `internal/payments`, `cmd/api`, `features/family/InvitationPage.tsx`, `features/plans/`). Rutas y líneas en la conversación de la spec; aquí solo las decisiones.

## R1. De dónde sale el estado del plan propio para el aviso (FR-001, FR-002, FR-007)

**Decisión**: el frontend lo lee con lo que ya existe — la cuenta (`useCurrentAccount`: `plan`) y `GET /accounts/{accountId}/subscription` (`renews`, `nextRenewalAt`, `status`) — **solo** cuando la vista previa dice `emailMatches: true` y la persona tiene cuenta. La vista previa de la invitación **no** gana datos del plan.

- «Renovación activa» = `subscription.status ∈ {active, grace}` y `renews: true`. Fecha = `nextRenewalAt`.
- «Plan dado a mano» = `account.plan === 'paid'` y sin suscripción abierta (o la ruta de suscripción no existe porque los pagos no están configurados).
- Sin plan propio, o con la renovación cancelada o pendiente: ningún aviso de cobro.

**Justificación**: `payments` ya importa `family` (`familyOf`), así que `family` no puede leer la suscripción sin una interfaz y un setter en `cmd/api` (el servicio de familia se construye antes que el de pagos, y el de pagos puede no existir). Reutilizar la lectura que ya usa Planes es más simple (Principio V), no expone el plan de nadie más (cada ruta es `ownsAccount`) y no duplica la regla de «renueva».

**Alternativas**: agregar el plan a la respuesta de la vista previa (interfaz `RenewalReader` inyectada en `family`): más acoplamiento y una segunda fuente de la regla; descartada.

## R2. La regla de la dueña con invitados (FR-008, FR-010, FR-011)

**Decisión**: en `family.Repository.Accept`, dentro de la transacción y después de bloquear, si la persona que acepta tiene en **su** familia (`family_account_id = persona`) al menos un `family_members` con `status = 'active'` o una `family_invitations` con `status = 'pending'` y `expires_at >= now()`, se devuelve `ErrOwnerHasGuests` → **409 `owner_has_guests`**, sin escribir nada. La vista previa gana `ownerHasGuests: boolean` (mismo cálculo, sin bloqueo) para que la pantalla no ofrezca «Aceptar».

- La vista previa hoy identifica a la persona solo por `clerkUserID`; para `ownerHasGuests` se resuelve su cuenta igual que ya lo hace aceptar. Sin cuenta: `false`.
- Invitaciones vencidas no cuentan (mismo filtro que `placesTaken`).

## R3. Atomicidad y orden de candados (FR-010, SC-004)

**Decisión**: `Accept` bloquea **las dos cuentas** (la dueña que invita y la persona que acepta) en **una** sentencia ordenada por id: `SELECT id, plan FROM accounts WHERE id = ANY($1) ORDER BY id FOR UPDATE`, reemplazando el `lockOwner` actual dentro de `Accept`. `CreateInvitation` ya bloquea la fila de la dueña (`lockOwner`); además, **dentro de su transacción y después de ese bloqueo**, revisa que la dueña no sea integrante activa de otra familia (si lo es → `ErrAlreadyInFamily`, 409 `already_in_family`).

**Justificación**: crear una invitación y aceptar otra familia de la misma persona bloquean la misma fila, así que se serializan: si la invitación entra primero, aceptar ve la pendiente y responde 409; si aceptar entra primero, crear ve que ya es integrante y no deja una invitación colgando en su familia vieja. `actorAndFamily` decide la familia **antes** de la transacción, por eso la revisión va dentro. Bloquear las dos cuentas ordenadas por id evita el interbloqueo de dos dueñas que aceptan a la vez la invitación de la otra (sin orden, Postgres abortaría una con `40P01` y saldría un 500).

## R4. Dos aceptaciones simultáneas (FR-012, SC-005)

**Decisión**: con R3 la persona queda bloqueada, así que la segunda aceptación espera y luego ve la membresía activa (`ErrAlreadyInFamily`). Como red, el `INSERT` en `family_members` traduce un `23505` sobre `uq_family_members_active_person` a `ErrAlreadyInFamily` (con `pgconn.PgError`, como ya hace `internal/account`). No hay helper compartido; se hace en línea en `family` (una función pequeña), sin crear un paquete nuevo.

## R5. Cancelar la renovación desde la invitación (FR-003 a FR-006)

**Decisión**: después de que `accept` responde bien, si R1 dijo «renovación activa», la tarjeta de la invitación **no navega todavía**: muestra el paso «Ya eres parte de la familia de Ana» con «Cancelar mi renovación» (abre el mismo `ConfirmDialog` y textos de Planes, `cancelDialog(paidThrough)`) y «Ahora no». Cancelar usa `useCancelSubscription` (la misma ruta `POST /accounts/{id}/subscription/cancel`). Al terminar (cancelado o «Ahora no») navega a donde navega hoy (`/familia/como-seguir` o `/home`). Si falla, el diálogo muestra el error de Planes (`CANCEL_ERROR`) y la persona puede reintentar o «Ahora no»; la membresía ya existe.

**Justificación**: misma acción, mismas reglas y mismo texto de confirmación que Planes (FR-004); sin endpoint nuevo.

## R6. Dos diseños (FR-015)

**Decisión**: `InvitationPage` ya rinde un solo contenido dentro de `Card`, que cambia fondo, espaciado y logo con `useIsDesktop`. Los avisos y el paso de cancelar van dentro de ese contenido, así que salen en los dos diseños sin mezclar clases responsivas. E2E a 390 y 1280 px.

## R7. Textos (FR-013, FR-014, SC-006)

**Decisión**: un módulo de textos `features/family/acceptText.ts` con su prueba de redacción (`acceptText.test.ts`, como `firstUseText.test.ts`): sin «pagas de más», «doble», «desperdicias», «ahorra», signos de exclamación ni imperativos de venta; deben aparecer la fecha y «sin reembolso». Borradores en [contracts/ui.md](contracts/ui.md).

## R8. Pruebas E2E

**Decisión**: un spec nuevo `frontend/e2e/familia-aceptar.spec.ts` (hoy ningún E2E acepta una invitación). Siembra: la dueña que invita con `setAccountPlan('paid')`; la persona con suscripción vigente con una fila en `subscriptions` (estado `active`, `next_renewal_at` y `paid_through` futuros) y `plan_source = 'subscription'` por SQL en el helper, y `PAYMENTS_DRIVER=fake` para que cancelar funcione con el proveedor falso. Casos: aviso + cancelar, «Ahora no», plan a mano, dueña con invitada (sin «Aceptar» y 409 directo), dueña sin invitados acepta.

## R9. Spec 074

**Decisión**: su caso límite («La persona es dueña de su propia familia con invitados: hoy no puede aceptar otra familia») pasa a ser cierto; se agrega «(spec 096)» a esa línea. Sin cambio en `childmerge`.
