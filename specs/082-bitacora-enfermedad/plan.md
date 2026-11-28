# Plan de Implementación: Bitácora de temperatura y síntomas

**Rama**: `feature/082-bitacora-enfermedad` | **Fecha**: 2026-11-28 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/082-bitacora-enfermedad/spec.md`

## Resumen

Una bitácora de anotaciones con hora por hijo y por titular (temperatura en °C con lugar de toma, síntomas del catálogo de la spec 012 y nota), con liga opcional a una consulta de la misma persona, en lista (cualquier plan) y en gráfica de temperatura (plan completo, decidido por el servidor), sin umbrales ni juicios. Backend: paquete nuevo `internal/illnesslog` con la forma de `internal/growth`, tablas `illness_log_entries` e `illness_log_symptoms` (migración `0042`), permisos con los guardas existentes (`seesChild`, `seesPerson`, `fullPerson`) y la regla «el autor corrige lo suyo» en el SQL. Frontend: `features/illnessLog/` (sección en el detalle del hijo y en `/yo`, página con gráfica SVG propia y lista, formulario). Se integra con el PDF (050), la descarga y la purga (070), la unión de hijos (074) y el modo sin conexión (067). Detalle en [research.md](research.md).

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.4 (backend), TypeScript + React 19 (frontend PWA)

**Dependencias Principales**: chi, pgx (backend); TanStack Query, React Router, Tailwind v4, `@react-pdf/renderer` (ya en el PDF). Sin dependencias nuevas.

**Almacenamiento**: PostgreSQL, migración `0042_illness_log.sql` ([data-model.md](data-model.md))

**Pruebas**: `go test` con Postgres real; Vitest + Testing Library; Playwright (Chromium y WebKit, 390 y 1280 px) con `scripts/e2e-local.sh`

**Plataforma Objetivo**: API en Railway; PWA en teléfono (iOS/Android instalada) y navegador de escritorio

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: lista de 50 anotaciones y gráfica de 30 días en < 300 ms en el servidor; anotar en < 20 s (SC-001)

**Restricciones**: Principio I (nada de umbrales ni juicios), datos de salud solo en el cuerpo, 4.5:1, dos diseños sin mezclar

**Escala/Alcance**: hasta 5000 anotaciones por sujeto; 3 pantallas nuevas en dos diseños + 4 integraciones

## Verificación de la Constitución

| Principio | Revisión | Estado |
|---|---|---|
| I. Registra, nunca interpreta | La app guarda lo que el padre observó; la gráfica solo dibuja lo anotado, sin líneas de referencia, bandas, colores de alerta, promedios ni palabras de juicio; el rango 30–45 °C es una revisión de captura que no se muestra; prueba de redacción `illnessLogText.test.ts` | ✅ |
| II. Privacidad | Nota y síntomas solo en el cuerpo, nunca en direcciones ni en `error_logs`; lo del titular privado por omisión (spec 058); entra en la descarga y la purga. **Pendiente del dueño**: aviso de privacidad | ✅ (con pendiente) |
| III. Stack fijo | Go, React PWA, PostgreSQL; sin librerías nuevas | ✅ |
| IV. Freemium disciplinado | Anotar y ver todo lo anotado es de cualquier plan, sin límite por uso (el tope de 5000 es contra abuso); solo la gráfica es del plan completo, como la de crecimiento | ✅ |
| V. Simplicidad | Sin entidad «episodio», sin avisos, sin anotar sin conexión; reutiliza guardas, catálogo, selector de síntomas, gráfica y patrones de corrección. Amplía el MVP («timeline de consultas», «gráfica»), pedido por el dueño desde el BACKLOG | ✅ |
| VI. Cobertura | Pruebas unitarias > 90 % del paquete nuevo y de `features/illnessLog/`; E2E del flujo crítico (anotar, gráfica, permisos) en los dos anchos | ✅ |

**Re-verificación tras el diseño**: sin violaciones; no hace falta «Seguimiento de complejidad».

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/082-bitacora-enfermedad/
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
backend/
├── migrations/0042_illness_log.sql                 # nuevo
├── internal/illnesslog/                            # nuevo: model, validate, repository, service, handler, errors (+ _test)
├── internal/server/router.go                       # rutas del hijo y del titular
├── internal/historyexport/                         # sections.illnessLog
├── internal/dataexport/collect.go                  # bitacora, bitacora_sintomas
├── internal/accountdeletion/purge.go               # autor nulo + DELETE
├── internal/childmerge/                            # mover la tabla, conteo, inventory_test
└── cmd/api/main.go                                 # cablear el handler

frontend/src/
├── features/illnessLog/                            # nuevo: api, hooks, IllnessLogPage, IllnessLogSection, IllnessLogForm,
│                                                   #   TemperatureChart (SVG), EntryRow, illnessLogText(+test), lógica pura
├── features/consultations/ChildDetailPage.tsx      # sección «Bitácora» en SECTIONS
├── features/consultations/ConsultationDetailPage.tsx # «Anotado en la bitácora»
├── features/profile/ProfilePage.tsx                # sección en /yo (+ SharedProfilePage)
├── features/pdfExport/                             # casilla y document/IllnessLog.tsx
├── features/plans/planCopy.ts                      # motivo illness_chart
├── shared/offline/persistPolicy.ts                 # raíz illness-log
└── App.tsx (rutas)

frontend/e2e/bitacora.spec.ts                       # nuevo
```

**Decisión de Estructura**: aplicación web existente (`backend/` + `frontend/`); un paquete y una feature nuevos, y cambios puntuales en las integraciones listadas en [research.md](research.md) R10.

## Al terminar

- Actualizar `CLAUDE.md`, `backend/CLAUDE.md` y `frontend/CLAUDE.md` con el módulo nuevo.
- Marcar la idea como hecha en `BACKLOG.md` y anotar lo que queda fuera (anotar sin conexión, episodios, gráfica en el PDF).
- **Pendientes del dueño**: aplicar la `0042` en DEV antes del merge y actualizar el aviso de privacidad.
