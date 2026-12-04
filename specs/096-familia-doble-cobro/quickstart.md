# Guía de validación: spec 096

Prerrequisitos: `scripts/e2e-local.sh` (base propia, `PAYMENTS_DRIVER=fake`); backend `go test ./internal/family/... ./internal/payments/...` con `DATABASE_URL` local.

| # | Escenario | Resultado esperado |
|---|---|---|
| 1 | Persona con suscripción activa abre la invitación de una familia de pago | Aviso A con la fecha; «Aceptar» visible |
| 2 | Acepta y toca «Cancelar mi renovación» → confirma | Paso C → «Listo…»; en Planes la renovación está cancelada y el plan vigente hasta la fecha |
| 3 | Acepta y toca «Ahora no» | Navega como hoy; en Planes la renovación sigue activa |
| 4 | Cancelar falla (proveedor falso con error) | Error de Planes; sigue siendo integrante; puede reintentar o seguir |
| 5 | Plan dado a mano | Aviso A2; sin oferta de cancelar después de aceptar |
| 6 | Sin plan propio / renovación cancelada | Sin aviso de cobro ni paso C |
| 7 | Dueña con una integrante activa abre la invitación | Aviso B, sin «Aceptar»; `POST …/accept` directo → 409 `owner_has_guests`, invitación sigue pendiente |
| 8 | Dueña con solo una invitación pendiente vigente | Igual que 7; con la invitación vencida, sí acepta |
| 9 | Dueña sin invitados | Acepta como cualquiera |
| 10 | Dos aceptaciones simultáneas de la misma persona (prueba de Go) | Una 200, otra 409 `already_in_family`; ninguna fila 500 en `error_logs` |
| 11 | Dueña crea una invitación y acepta otra familia a la vez (prueba de Go) | Nunca quedan las dos cosas: o 409 al aceptar o 409 al crear |
| 12 | Dos dueñas que se invitaron mutuamente aceptan a la vez la invitación de la otra (prueba de Go) | Sin interbloqueo ni 500: las dos reciben 409 `owner_has_guests` (cada una tiene una invitación pendiente) |
| 13 | E2E a 390 y 1280 px, Chromium y WebKit | Pasan 1, 2, 3, 5, 7, 9 |
