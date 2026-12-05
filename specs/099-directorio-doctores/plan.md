# Plan de Implementación: Directorio de doctores de la familia

**Rama**: `feature/099-directorio-doctores` | **Fecha**: 2026-12-04 | **Spec**: [spec.md](spec.md) | **Mock**: [referencia/Directorio de doctores PediTrack.dc.html](referencia/)

## Resumen

Un directorio por familia, del mismo modelo que el botiquín (spec 062): tabla nueva `family_doctors` de la **cuenta dueña de la
familia** y un enlace opcional `doctor_id` en `consultations` y en `consultation_appointments` (migración `0045`, solo agrega).
Paquete backend nuevo `internal/doctors` con las rutas `/accounts/{accountId}/doctors…` (`seesAccount`/`fullAccount` sobre
`access.OnAccount`) y `/doctors/{doctorId}` (guarda nueva `access.OnDoctor`), **sin plan**. Las consultas y las citas aceptan un
`doctorId` opcional al crear y editar y responden `doctor {id, specialty, phone}` cuando el enlace **es válido** (el doctor es del
directorio de la familia de la consulta: se deriva en cada lectura, así una salida de la familia o una unión de hijos nunca muestra
un doctor ajeno). El detalle del doctor lista sus consultas y citas **filtradas por el nivel de quien mira** (la misma regla de
`access`). «Agregar desde tus consultas» lee los nombres escritos sin ligar y crea el doctor ligando, si se marcó la casilla, las
consultas de ese nombre exacto en la misma transacción. Frontend `features/doctors/` (lista, detalle, formulario, «Agregar desde
tus consultas»), un **combobox** nuevo en `shared/ui` para el campo «Doctor» de la consulta y de la cita, el enlace con «Llamar»
en el detalle de la consulta y en la tarjeta de la cita, la fila de «Lo demás» y «Doctores» en la barra lateral. Construido del
mock entregado (estados A–G), medido a 390 y 1280 px.

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27 (backend), TypeScript + React 19 (PWA)
**Dependencias**: pgx v5, chi; TanStack Query, React Router, React Hook Form, Tailwind v4 (ya en el proyecto; nada nuevo)
**Almacenamiento**: PostgreSQL: tabla nueva `family_doctors`; columnas nuevas `consultations.doctor_id` y `consultation_appointments.doctor_id` (`NULL`, FK `ON DELETE SET NULL`)
**Pruebas**: `go test` contra la base real (también con `pool_max_conns=4`), Vitest + Testing Library, Playwright con `scripts/e2e-local.sh`
**Plataforma**: Railway (API) y Cloudflare Pages (PWA)
**Tipo**: web (backend + frontend)
**Metas**: la lista y las sugerencias son una sola petición (≤ 200 doctores, filtrado en el teléfono); el detalle, una petición
**Restricciones**: `*httpx.Responder`; textos libres solo en cuerpos; migración solo aditiva (spec 091); sin plan (Principio IV)
**Escala**: hasta 200 doctores por familia; cientos de consultas ligadas

## Verificación de la Constitución

| Principio | Cómo se cumple |
|---|---|
| I. Registra, nunca interpreta | Sin calificaciones, «favorito», «recomendado» ni orden por uso; orden alfabético; nunca junta nombres por su cuenta (F); prueba de redacción. |
| II. Privacidad | Nombre, teléfonos, dirección y nota solo en cuerpos; el detalle del doctor nunca lista una consulta que quien mira no puede abrir; el enlace a Maps solo sale si el padre lo toca; ni el teléfono del hijo ni otra familia ven el directorio. |
| III. El servidor decide | Nivel (`OnAccount`, `OnDoctor`), tope y validez del enlace en el servidor, en transacciones con la fila de la dueña bloqueada. |
| IV. No se cobra lo básico | Cualquier plan (decisión del dueño). |
| V. Piezas pequeñas | Un paquete backend, un módulo frontend y un combobox reutilizable; consultas y citas solo ganan un campo opcional. |
| VI. Pruebas | Backend contra la base real con las pruebas de inventario (purga, unión, exportación), frontend > 90 %, E2E a 390 y 1280 px en Chromium y WebKit. |

**Gate**: pasa. Revisado tras el diseño: sin cambios.

## Estructura

### Documentación

```text
specs/099-directorio-doctores/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md · tasks.md
├── contracts/api.md · contracts/ui.md
├── checklists/requirements.md
└── referencia/Directorio de doctores PediTrack.dc.html · desviaciones.md
```

### Código

```text
backend/migrations/0045_family_doctors.sql
backend/internal/doctors/            # model, validate (puro), sortkey (puro), repository, link, names, service, handler (+ Swagger), pruebas
backend/internal/access/             # OnDoctor + ConsultationLevelSQL/AppointmentLevelSQL exportados (la misma regla de siempre)
backend/internal/consultation/       # doctorId al crear/editar, doctor en listado y detalle (linkSQL de doctors)
backend/internal/appointment/        # doctorId al crear/editar, doctor en la respuesta
backend/internal/server/router.go    # rutas nuevas (seesAccount / fullAccount / seesDoctor / fullDoctor) + filas en router_test.go
backend/internal/accountdeletion/purge.go, dataexport/collect.go, childmerge/   # inventarios
backend/cmd/api/main.go              # cableado
backend/internal/docs/               # Swagger regenerado

frontend/src/features/doctors/
├── types.ts · api.ts · hooks.ts · doctorsAccess.ts
├── doctorsText.ts (+ prueba de redacción) · sortKey.ts · phone.ts (de childRecord/callLink.ts, compartido)
├── DoctorsPage.tsx (A–A5) · DoctorPage.tsx (B, B2) · DoctorFormPage.tsx (C–C3) · ImportNamesPage.tsx (F)
├── DoctorRow.tsx · DoctorLink.tsx (E, E1, E2) · SaveToDirectoryDialog.tsx (D1b) · DoctorsEntry.tsx (G)
frontend/src/shared/ui/Combobox.tsx (+ test)                          # D, D2, D3
frontend/src/features/consultations/ConsultationForm.tsx, ConsultationDetailPage.tsx
frontend/src/features/appointments/AppointmentFields.tsx, AppointmentCard.tsx
frontend/src/features/home/MoreLinks.tsx, ChildrenSidebar.tsx
frontend/src/shared/offline/persistPolicy.ts                          # raíces 'doctors', 'doctor'
frontend/src/App.tsx                                                  # rutas /doctores…
frontend/e2e/doctores.spec.ts
```

## Seguimiento de Complejidad

Sin violaciones.
