---
description: "Tareas de la spec 096: aceptar una invitación a una familia sin doble cobro ni invitados sin aviso"
---

# Tareas: Aceptar una invitación a una familia sin doble cobro ni invitados sin aviso

**Entrada**: `specs/096-familia-doble-cobro/` (spec.md, plan.md, research.md, data-model.md, contracts/api.md, contracts/ui.md, quickstart.md)

**Pruebas**: obligatorias (constitución, Principio VI).
- Las unitarias deben superar el 90 % en Go y en React.
- Hay E2E del flujo a 390 y 1280 px, en Chromium y WebKit, con `scripts/e2e-local.sh`.
- Cada tarea de código incluye sus pruebas en el `_test.go` o `.test.ts(x)` de su archivo.
- Se sigue ub-mode: TDD (prueba que falla primero), `crapper` (CRAP < 10), `dryer` y `mutator` sobre lo nuevo, y commits pequeños con push de la rama.

**Organización**: por historia de usuario (US1–US3 de spec.md). **Sin migración y sin rutas nuevas.**

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- Las rutas son relativas a la raíz del repositorio

---

## Fase 1: Configuración

- [X] T001 Crear una base de pruebas propia para la rama (p. ej. `peditrack_t096`, a partir de `DATABASE_URL` de `backend/.env.local` sin imprimirla) y aplicarle todas las migraciones con `cd backend && go run ./cmd/migrate apply`. Correr `go test ./internal/family/... ./internal/payments/...` en verde como línea base.

---

## Fase 2: Fundamental (bloquea US2 y US3)

**Propósito**: el candado ordenado de `Accept`, que usan las reglas de US2 y US3.

- [X] T002 En `backend/internal/family/repository.go`, `Accept`:
  - reemplazar el `lockOwner` de la dueña que invita por **un solo** `SELECT id, plan::text FROM accounts WHERE id = ANY($1) ORDER BY id FOR UPDATE` con las dos cuentas (la dueña que invita y la persona que acepta), en orden de id, sin interbloqueo (research R3);
  - leer de ahí el plan de la dueña para la revisión de `ErrPlanRequired`, que sigue igual.
  Prueba en `backend/internal/family/` (archivo de pruebas de aceptar): todos los casos actuales de `Accept` siguen pasando (idempotente, `email_mismatch`, vencida, plan, `already_member`, `already_in_family`).

**Punto de control**: `go test ./internal/family/...` en verde, sin cambio de comportamiento.

---

## Fase 3: Historia de Usuario 2 - Una dueña con invitados no puede irse a otra familia (Prioridad: P1) 🎯 MVP

**Objetivo**: la regla `owner_has_guests` en el servidor y en la pantalla de la invitación.

**Prueba independiente**: quickstart filas 7, 8, 9 y 11.

### Backend

- [X] T003 [US2] En `backend/internal/family/errors.go` agregar `ErrOwnerHasGuests`. En `backend/internal/family/handler.go`, en `writeError`, mapearlo a **409 `owner_has_guests`** como los demás 409 (respuesta esperada, no un 500). Prueba del mapeo en el `_test.go` del handler.
- [X] T004 [US2] En `backend/internal/family/repository.go`, `Accept`, después del candado de T002 y antes del `INSERT`: si existe un `family_members` con `family_account_id = persona AND status = 'active'` **o** una `family_invitations` con `family_account_id = persona AND status = 'pending' AND expires_at >= now()`, devolver `ErrOwnerHasGuests` sin escribir nada.
  Pruebas (Postgres real):
  - una dueña con una integrante activa → `ErrOwnerHasGuests`, sin membresía nueva, y la invitación sigue `pending`;
  - una dueña con solo una invitación pendiente vigente → igual;
  - una dueña con solo una invitación **vencida** → acepta;
  - una dueña sin invitados → acepta;
  - una persona sin familia propia → acepta como hoy.
- [X] T005 [US2] En `backend/internal/family/repository.go`, función `OwnerHasGuests(ctx, accountID) (bool, error)`: la misma condición de T004, sin bloqueo, reutilizada por la vista previa. Si es posible, una sola expresión SQL compartida con T004 para no duplicar la regla (`dryer`). Pruebas: los mismos casos que T004.
- [X] T006 [US2] Vista previa de la invitación:
  - en `backend/internal/family/service.go`, `Preview`, calcular `OwnerHasGuests` para la cuenta de la persona con sesión, resuelta igual que en `Accept`;
  - devolver `false` si no tiene cuenta o si `EmailMatches` es `false`;
  - en `backend/internal/family/handler.go`, `previewResponse`, agregar `ownerHasGuests bool` (`json:"ownerHasGuests"`, siempre presente).
  Pruebas de servicio y handler: los cuatro casos (con invitados, sin invitados, sin cuenta, correo que no coincide).
- [X] T007 [US2] En `backend/internal/family/repository.go`, `CreateInvitation`:
  - dentro de la transacción y **después** de `lockOwner`, si la cuenta dueña (`familyID`) es integrante activa de otra familia (`family_members` con `account_id = familyID AND status = 'active'`), devolver `ErrAlreadyInFamily` (409 `already_in_family`) sin crear nada (research R3).
  Pruebas:
  - el caso directo;
  - **concurrencia**: una dueña sin invitados crea una invitación y, al mismo tiempo, acepta la de otra familia; nunca quedan las dos cosas (o 409 al aceptar o 409 al crear). Dos goroutines con su propia conexión y una barrera, repetido varias veces.
- [X] T008 [US2] Prueba de concurrencia en Go (quickstart fila 12): dos dueñas que se invitaron mutuamente aceptan a la vez la invitación de la otra. Las dos reciben `ErrOwnerHasGuests`, sin interbloqueo (`40P01`) ni error inesperado.
- [X] T009 [US2] Regenerar Swagger (`backend/internal/docs/`) con el campo `ownerHasGuests` y el 409 `owner_has_guests` en los comentarios de los handlers de vista previa y aceptar.

### Frontend

- [X] T010 [P] [US2] En `frontend/src/features/family/types.ts` agregar `ownerHasGuests: boolean` a `InvitationPreview`. Actualizar las pruebas y los datos falsos de `api.test.ts` y `InvitationPage.test.tsx` que construyen una vista previa.
- [X] T011 [P] [US2] Crear `frontend/src/features/family/acceptText.ts` con los textos de `contracts/ui.md` (A, A2, B, C, «Listo…», la nota «También puedes hacerlo después en Planes.»), como funciones que reciben el nombre de pila de la dueña y la fecha ya formateada.
  Crear `acceptText.test.ts`:
  - cada texto contiene la fecha y el nombre cuando corresponde;
  - el de C dice «No hay reembolso»;
  - **prueba de redacción**: ningún texto contiene «pagas de más», «doble cobro», «desperdici», «ahorra», «aprovecha», «no pierdas», «¡» ni «!».
- [X] T012 [US2] En `frontend/src/features/family/InvitationPage.tsx`, `Offer`:
  - con `ownerHasGuests: true` mostrar el aviso B (tono informativo, no de error), con el enlace «Ir a Familia» (`/familia`), y **no** mostrar «Aceptar»;
  - en `messageOf`, el código `owner_has_guests` muestra el mismo aviso B (caso de otra pestaña).
  Pruebas en `InvitationPage.test.tsx`: sin «Aceptar» y con el enlace; el 409 al aceptar muestra el aviso B.

**Punto de control**: US2 completa y probable sola (quickstart 7–9, 11, 12).

---

## Fase 4: Historia de Usuario 1 - Saber que la familia ya me cubre y poder cancelar mi renovación (Prioridad: P1)

**Objetivo**: el aviso antes de aceptar y el paso «Cancelar mi renovación» después, solo en el frontend (research R1, R5).

**Prueba independiente**: quickstart filas 1–6.

- [X] T013 [P] [US1] Crear `frontend/src/features/family/ownPlan.ts`, una función pura `ownPlanStanding(account, subscriptionState)`. Devuelve:
  - `{ kind: 'renewing', nextRenewalAt, paidThrough }` si `subscription.status ∈ {active, grace}` y `renews === true`;
  - `{ kind: 'manual' }` si `account.plan === 'paid'` y no hay suscripción abierta, o la información de suscripción no está disponible;
  - `{ kind: 'none' }` en cualquier otro caso: sin plan, cancelada, pendiente o terminada.
  `ownPlan.test.ts` cubre todos los estados de la spec 045 (`pending`, `active`, `grace`, `canceled`, `ended`), `renews` falso, la suscripción nula y la cuenta `free`.
- [X] T014 [US1] En `InvitationPage.tsx`:
  - con `emailMatches` y cuenta, leer la suscripción propia con la consulta que ya usa Planes (reutilizar el hook o `api` de `features/plans/`, sin duplicar la petición);
  - antes de «Aceptar», mostrar el aviso A (`renewing`, con la fecha formateada como en Planes) o A2 (`manual`). Nada con `none`.
  - Si la suscripción tarda o falla, no bloquear «Aceptar» y no mostrar aviso (mientras carga, ningún aviso: ni A ni A2). Si se acepta con la lectura aún en curso, se espera hasta 5 s después de aceptar y, con renovación activa, se muestra el paso C (FR-001, ajustado tras la revisión del PR #121).
  Pruebas: los tres casos y el error.
- [X] T015 [US1] En `InvitationPage.tsx`, después de que `accept` responde bien:
  - con `renewing`, **no navegar**: mostrar el paso C en la misma tarjeta, con «Cancelar mi renovación» (sólido) y «Ahora no» (secundario, foco inicial);
  - «Cancelar mi renovación» abre el `ConfirmDialog` de Planes con `cancelDialog(paidThrough)`, y al confirmar usa `useCancelSubscription`;
  - con éxito, el texto «Listo…» y «Continuar»;
  - con error, `CANCEL_ERROR` en el diálogo y la nota de Planes. La persona puede reintentar o cerrar y tocar «Ahora no»;
  - «Continuar» y «Ahora no» navegan a donde se navega hoy (`/familia/como-seguir` o `/home`, con la misma regla);
  - con `manual` o `none`, se navega directo, como hoy.
  Pruebas: cancelar con éxito, cancelar con error y reintento, «Ahora no», y navegación directa sin renovación. También que **nunca** se llama a cancelar sin confirmar.
- [X] T016 [US1] Revisar que el contenido nuevo sale en los dos diseños (la `Card` existente con `useIsDesktop`, research R6): una prueba a cada ancho o con `useIsDesktop` simulado, y sin clases `lg:` que mezclen diseños.

**Punto de control**: US1 completa (quickstart 1–6).

---

## Fase 5: Historia de Usuario 3 - Aceptar dos veces a la vez no da un error del servidor (Prioridad: P3)

- [X] T017 [US3] En `backend/internal/family/repository.go`, `Accept`: si el `INSERT` en `family_members` falla con un `*pgconn.PgError` de código `23505` sobre `uq_family_members_active_person`, devolver `ErrAlreadyInFamily`. Usar una función pequeña local a `family`, como `mapInsertError` de `internal/account`. Pruebas:
  - unitaria de la función con un `PgError` falso;
  - concurrencia en Postgres real (quickstart fila 10): dos aceptaciones simultáneas de la misma persona a familias distintas dan una con éxito y otra con `ErrAlreadyInFamily`. El handler responde 409 y no se escribe ninguna fila 500 en `error_logs`.

---

## Fase 6: E2E y pulido

- [X] T018 En `frontend/e2e/helpers.ts`, agregar un helper que siembre por SQL (con `pg`, como `setAccountPlan`) una suscripción **activa** de una cuenta. Debe dejar:
  - en `subscriptions`: proveedor `fake`, estado `active`, `paid_through` y `next_renewal_at` a un año, más lo que exija el esquema de la `0027`;
  - en `accounts`: `plan = 'paid'` y `plan_source = 'subscription'`.
  Así cancelar funciona con `PAYMENTS_DRIVER=fake`. Antes de escribirlo, revisar en `backend/migrations/0027_subscriptions.sql` las columnas obligatorias.
- [X] T019 Crear `frontend/e2e/familia-aceptar.spec.ts` con los diseños de 390 y 1280 px:
  - (a) una persona con suscripción activa abre la invitación de una familia de pago: ve el aviso A con la fecha, acepta, cancela su renovación, ve «Listo…» y en Planes la renovación aparece cancelada;
  - (b) lo mismo con «Ahora no»: en Planes la renovación sigue activa;
  - (c) plan dado a mano (`setAccountPlan('paid')` sin suscripción): aviso A2 y navegación directa;
  - (d) una dueña con una integrante activa: aviso B, sin «Aceptar», y un `POST /family/invitations/accept` directo responde 409 `owner_has_guests`;
  - (e) una dueña sin invitados acepta.
  Correrlo con `scripts/e2e-local.sh e2e/familia-aceptar.spec.ts` y con `E2E_PROJECT=webkit`. **Nunca** se prueba por primera vez en CI.
- [X] T020 [P] En `specs/074-unir-hijo-duplicado/spec.md`, línea 146 (caso límite «La persona es dueña de su propia familia con invitados»), cambiar «(spec 032); no cambia» por «(spec 032; lo hace cumplir la spec 096)».
- [X] T021 Pasada de ub-mode sobre lo nuevo:
  - `crapper --no-coverage` (CRAP < 10; ojo con la complejidad de `Accept` e `InvitationPage`);
  - `dryer` (la regla de T004 y T005 sin duplicar);
  - `mutator` si corre en este equipo. Si no corre (OneDrive y Windows), dejar anotado el motivo.
  - Resultado (2026-12-04): `crapper --no-coverage` sin funciones nuevas con CC ≥ 10 (`messageOf` pasó de switch a tabla; lo más alto de lo nuevo: `checkMayJoin` 8, `ownPlanStanding` 8); `dryer`: solo `acceptText.ts` (dos funciones con la misma forma y textos distintos, falso positivo). `mutator` **no corre en este equipo**: el frontend falla porque llama `npm` (que en Windows es `npm.cmd`) sin shell (`WinError 2`), y el de Go copia el repositorio a un directorio de trabajo donde el archivo embebido `invitation_email.html` queda como «irregular file» (OneDrive) y `go test` no compila. Sin esos mutantes, la cobertura de las pruebas (family 91 %, ownPlan/acceptText/OwnPlanNotice/RenewalStep al 100 % de líneas) es la evidencia.
- [X] T022 Cobertura:
  - `cd backend && go test ./... -cover`, con `internal/family` arriba del 90 %;
  - `cd frontend && npx vitest run --coverage`, con lo nuevo arriba del 90 %.
- [X] T023 [P] Documentación:
  - `CLAUDE.md`: entrada de la spec 096;
  - `backend/CLAUDE.md`: fila de `internal/family` con `owner_has_guests`, el candado ordenado de las dos cuentas y el 409 de la carrera;
  - `frontend/CLAUDE.md`: `features/family/ownPlan.ts`, `acceptText.ts` y el paso C;
  - `BACKLOG.md`: marcar «Familia: quien ya paga o ya es dueña de una familia acepta otra invitación» como hecha en `specs/096-familia-doble-cobro/` y anotar lo que queda fuera (reembolsos, cancelar en automático, correo y «mudar» una familia).
- [X] T024 Validar la guía `quickstart.md` fila por fila y abrir el PR a `develop`.

---

## Dependencias y orden de ejecución

- **Fase 1 → Fase 2 → (US2 ∥ US1) → US3 → Fase 6.**
- US2 (backend) depende de T002. US1 es solo frontend y no depende del backend nuevo (puede ir en paralelo con el backend de US2), pero T012 y T015 tocan el mismo `InvitationPage.tsx`: hacerlas una después de la otra.
- US3 (T017) toca `Accept` como T002 y T004: va después de ellas.
- T018 → T019. T020 y T023 en cualquier momento después de que el comportamiento esté hecho.

### Oportunidades de paralelo

- T010, T011 y T013 (archivos nuevos o separados del frontend) mientras se hace el backend T003–T008.
- T020 y T023 al final, en paralelo.

## Estrategia de implementación

1. **MVP = US2** (Fases 1–3). Cierra el hueco que deja invitados sin aviso y corrige la regla del servidor. Se puede subir sola.
2. **US1** después: el aviso y la cancelación del doble cobro.
3. **US3** y las E2E al final.

Commits pequeños por tarea (`feat(096)`, `fix(096)`, `test(096)`, `docs(096)`) y push de la rama al avanzar.
