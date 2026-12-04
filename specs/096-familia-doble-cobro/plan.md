# Plan de Implementación: Aceptar una invitación a una familia sin doble cobro ni invitados sin aviso

**Rama**: `feature/096-familia-doble-cobro` | **Fecha**: 2026-12-04 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/096-familia-doble-cobro/spec.md`

## Resumen

Dos huecos al aceptar una invitación a una familia (specs 032/045/074).

**El doble cobro**:
- Se resuelve **solo en el frontend**, con lo que ya existe.
- La pantalla de la invitación lee la cuenta y la suscripción propia (`GET /accounts/{id}/subscription`).
- Antes de aceptar muestra un aviso neutral con la fecha de renovación.
- Después de aceptar ofrece «Cancelar mi renovación», con el mismo diálogo y la misma ruta que Planes.

**La dueña con invitados**:
- Se resuelve en el **backend**.
- `Accept` rechaza con **409 `owner_has_guests`** a quien tiene integrantes activos o invitaciones pendientes vigentes en su familia.
- La vista previa gana `ownerHasGuests` para no ofrecer «Aceptar».

**Atomicidad**:
- `Accept` bloquea juntas, ordenadas por id, la cuenta que invita y la que acepta, sin interbloqueo.
- Crear una invitación revisa dentro de su transacción que la dueña no sea ya integrante de otra familia.
- Un `23505` al insertar la membresía se responde 409 `already_in_family`, no 500.

Sin migración ni rutas nuevas. Detalle en [research.md](research.md).

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27 (backend), TypeScript + React 19 (frontend PWA)

**Dependencias Principales**: chi y pgx/pgconn (backend); TanStack Query, React Router y Tailwind v4 (frontend). Sin dependencias nuevas.

**Almacenamiento**: PostgreSQL, **sin migración**. Se usan `accounts`, `family_members`, `family_invitations` y `subscriptions` ([data-model.md](data-model.md)).

**Pruebas**:
- `go test` con Postgres real, incluidas las de concurrencia de `Accept` y `CreateInvitation`.
- Vitest + Testing Library.
- Playwright con `scripts/e2e-local.sh` (Chromium y WebKit, 390 y 1280 px, `PAYMENTS_DRIVER=fake`).

**Plataforma Objetivo**: API en Railway; PWA en teléfono y en escritorio.

**Tipo de Proyecto**: aplicación web (backend + frontend).

**Objetivos de Rendimiento**: la vista previa agrega una sola consulta `EXISTS`. La pantalla de la invitación agrega una petición (la suscripción) solo con `emailMatches` y cuenta.

**Restricciones**:
- Ninguna cancelación sin confirmar.
- Textos neutrales con prueba de redacción.
- Ningún dato de hijos ni de salud en los avisos ni en `error_logs`.
- Los dos diseños, sin mezclar.

**Escala/Alcance**: 1 código de error nuevo y 1 campo nuevo en la vista previa. 3 cambios en el repositorio de familia y 1 estado nuevo en la pantalla de la invitación. 1 E2E nuevo.

## Verificación de la Constitución

| Principio | Revisión | Estado |
|---|---|---|
| I. Registra, nunca interpreta | No toca datos médicos | ✅ |
| II. Privacidad | La vista previa no expone el plan de nadie: el frontend lee solo la suscripción de la sesión (`ownsAccount`). `ownerHasGuests` es solo de la persona con sesión. Sin datos de hijos en los textos | ✅ |
| III. Stack fijo | Go, React y PostgreSQL; sin librerías nuevas | ✅ |
| IV. Freemium disciplinado | Evita cobrar dos veces por lo mismo. Avisa y ofrece cancelar sin presión ni culpa (prueba de redacción). Nunca cancela solo y no hay reembolsos nuevos | ✅ |
| V. Simplicidad | Reutiliza la lectura y la cancelación de Planes en vez de mezclar `payments` en `family`. Sin migración ni rutas nuevas | ✅ |
| VI. Cobertura | Más de 90 % en `family` y en lo nuevo del frontend. Pruebas de concurrencia en Go. E2E del flujo en los dos anchos | ✅ |

**Re-verificación tras el diseño**: sin violaciones; no hace falta «Seguimiento de complejidad».

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/096-familia-doble-cobro/
├── spec.md
├── plan.md              # este archivo
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md
│   └── ui.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Código Fuente

```text
backend/internal/family/
├── errors.go                # ErrOwnerHasGuests
├── repository.go            # Accept: bloqueo de las dos cuentas por id, regla owner_has_guests, 23505 → ErrAlreadyInFamily;
│                            #   CreateInvitation: la dueña ya integrante de otra familia → ErrAlreadyInFamily;
│                            #   OwnerHasGuests (para la vista previa)
├── service.go               # Preview: ownerHasGuests (cuenta de la sesión; false sin cuenta o sin emailMatches)
├── handler.go               # previewResponse.ownerHasGuests; writeError: 409 owner_has_guests
└── *_test.go                # reglas, concurrencia (dos aceptaciones, crear + aceptar, dos dueñas cruzadas)
backend/internal/docs/       # Swagger regenerado

frontend/src/features/family/
├── types.ts, api.ts         # InvitationPreview.ownerHasGuests
├── InvitationPage.tsx       # avisos A/A2/B, paso C después de aceptar, messageOf('owner_has_guests')
├── ownPlan.ts (+test)       # lógica pura: renovación activa / plan a mano / nada, a partir de cuenta + suscripción
├── acceptText.ts (+test)    # textos y prueba de redacción
└── InvitationPage.test.tsx  # estados nuevos
frontend/src/features/plans/ # se reutilizan useCancelSubscription, cancelDialog, CANCEL_ERROR (sin cambios)
frontend/e2e/familia-aceptar.spec.ts   # nuevo
frontend/e2e/helpers.ts      # sembrar una suscripción activa (SQL) para la persona invitada
specs/074-unir-hijo-duplicado/spec.md  # el caso límite cita la spec 096
```

**Decisión de Estructura**: aplicación web existente. El backend se queda en `internal/family`. El frontend agrega dos módulos pequeños y puros en `features/family/` y reutiliza `features/plans/` sin cambiarlo.

## Al terminar

- Actualizar `CLAUDE.md`, `backend/CLAUDE.md` (fila de `internal/family`: `owner_has_guests` y los bloqueos) y `frontend/CLAUDE.md`.
- Marcar la entrada del BACKLOG como hecha y anotar lo que queda fuera: reembolsos, cancelar en automático, correos y «mudar» una familia.
- **Pendiente del dueño**: probar en DEV con una cuenta que tenga una suscripción de prueba de Mercado Pago (cancelar con el proveedor real).
