# Plan de Implementación: Medicamento «en caso de» (por razón necesaria)

**Rama**: `feature/095-medicamento-en-caso-de` | **Fecha**: 2026-12-03 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/095-medicamento-en-caso-de/spec.md`

## Resumen

Cada medicamento de una consulta (de un hijo o propia) tiene un **tipo**: «Con horario» (lo de hoy) o «En caso de», con una **indicación** escrita tal cual y sin frecuencia, duración, primera toma ni tomas programadas. Como el medicamento «en caso de» no tiene filas en `doses`, **nada de lo que se deriva de las tomas cambia** (tratamiento activo, regla del plan gratuito, «Tomas de hoy», recordatorios, calendario, progreso), igual que las consultas «solo registro». Cada vez que alguien lo da, lo **registra** en una tabla nueva `as_needed_doses` (hora, nota, autor); la app muestra «Última: …» y la lista, sin calcular nada (Principio I). Backend: columnas `kind`/`indication` en `medications` y la tabla nueva (migración `0044`), validación por tipo al crear y editar, «Ya no se usa» sin exigir tomas por delante, tres rutas para registrar, corregir y borrar bajo la consulta (nivel Mark; corrige el autor o Full) y dos lecturas para el bloque «En caso de» del hijo y de `/yo`. Frontend: segmentado del tipo en el formulario, tarjeta y diálogo propios, bloque en el detalle del hijo y en `/yo`, OCR que propone el tipo, PDF, descarga y modo sin conexión. Detalle en [research.md](research.md).

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27 (backend), TypeScript + React 19 (frontend PWA)

**Dependencias Principales**: chi, pgx (backend); TanStack Query, React Router, React Hook Form, Tailwind v4, `tesseract.js` y `@react-pdf/renderer` (ya en el proyecto). Sin dependencias nuevas.

**Almacenamiento**: PostgreSQL, migración `0044_as_needed_medications.sql` ([data-model.md](data-model.md)), aplicada por el API al arrancar (spec 091)

**Pruebas**: `go test` con Postgres real; Vitest + Testing Library; Playwright (Chromium y WebKit, 390 y 1280 px) con `scripts/e2e-local.sh`

**Plataforma Objetivo**: API en Railway; PWA en teléfono (iOS/Android instalada) y navegador de escritorio

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: registrar una toma en ≤ 2 toques y < 10 s (SC-003); el detalle de la consulta con hasta 500 tomas registradas por medicamento en < 300 ms en el servidor

**Restricciones**: Principio I (nada de intervalos, máximos ni consejos; prueba de redacción), indicación y notas solo en el cuerpo, migración aditiva («agregar antes que quitar»), 4.5:1, dos diseños sin mezclar

**Escala/Alcance**: 1 tabla nueva, 5 rutas nuevas, 4 cambios de contrato compatibles; 1 tarjeta, 1 diálogo y 1 bloque nuevos en dos diseños; 7 integraciones (OCR, PDF, descarga, purga, unión, sin conexión, calendario)

## Verificación de la Constitución

| Principio | Revisión | Estado |
|---|---|---|
| I. Registra, nunca interpreta | Guarda la indicación del médico tal cual y las horas en que la familia lo dio; nunca calcula «la siguiente», intervalos, máximos ni sugiere darlo; la confirmación de «otra toma hace < 10 min» es contra capturas duplicadas y lo dice; prueba de redacción `asNeededText.test.ts` | ✅ |
| II. Privacidad | Indicación y notas solo en el cuerpo, nunca en direcciones ni en `error_logs`; lo propio privado por omisión (spec 058); entra en la descarga y la purga. **Pendiente del dueño**: revisar si el aviso de privacidad debe nombrar las tomas registradas | ✅ (con pendiente) |
| III. Stack fijo | Go, React PWA, PostgreSQL; sin librerías nuevas; el OCR sigue en el teléfono | ✅ |
| IV. Freemium disciplinado | Registrar, corregir, borrar y finalizar en cualquier plan; el «en caso de» no cuenta para el límite del plan gratuito (decisión 3); el tope de 500 es contra abuso | ✅ |
| V. Simplicidad | Columnas en la tabla existente en vez de otra entidad; sin versión en la toma (R3); sin avisos, sin calendario, sin teléfono del hijo; amplía el MVP («foto→extracción→confirmación», «dosis tomada») por pedido del dueño desde el BACKLOG | ✅ |
| VI. Cobertura | > 90 % en `consultation` y en `features/asNeeded/`; E2E del flujo (crear, registrar, permisos, bloque, OCR) en los dos anchos | ✅ |

**Re-verificación tras el diseño**: sin violaciones; no hace falta «Seguimiento de complejidad». Nota: quitar el `NOT NULL` de `frequency_hours`/`duration_days` es aditivo, con el riesgo transitorio de R1 aceptado.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/095-medicamento-en-caso-de/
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
├── migrations/0044_as_needed_medications.sql       # nuevo
├── internal/consultation/
│   ├── model.go, service.go, handler.go            # kind, indication, asNeeded; validación por tipo; respuesta
│   ├── edit.go, edit_handler.go                    # kind_change, indicación, quitar con tomas registradas
│   ├── repository.go                               # insertar, leer, EndTreatment sin «nothing_to_end», ExtendTreatment not_scheduled
│   ├── asneeded.go, asneeded_handler.go            # nuevo: registrar, corregir, borrar, bloque del hijo/propio (+ _test)
│   └── export_batch.go                             # PDF
├── internal/server/router.go (+ router_test.go)    # 5 rutas nuevas con su nivel
├── internal/dataexport/collect.go                  # tipo, indicacion, tomas_en_caso_de
├── internal/accountdeletion/purge.go               # as_needed_doses antes de medications; autor nulo
├── internal/childmerge/inventory_test.go           # la tabla en el inventario
├── internal/historyexport/                         # medicamento «en caso de» en la respuesta del PDF
└── internal/docs/                                  # Swagger regenerado

frontend/src/
├── features/asNeeded/                              # nuevo: api, hooks, AsNeededCard, RecordGivenDialog, AsNeededBlock,
│                                                   #   asNeededText(+test), lógica pura (última, agrupar por día, duplicado reciente)
├── features/consultations/
│   ├── MedicationFieldset.tsx, ConsultationForm.tsx  # segmentado del tipo, indicación, edición
│   ├── prescriptionText.ts (+test)                 # asNeeded e indication en el OCR
│   ├── types.ts, ConsultationDetailPage.tsx        # kind/indication/asNeeded; la tarjeta según el tipo
│   └── TreatmentCalendar.tsx                       # colores solo con los medicamentos con horario
├── features/childDetail/                           # bloque «En caso de» después de «Hoy»
├── features/profile/ProfilePage.tsx, SharedProfilePage.tsx  # bloque en /yo y en el perfil compartido
├── features/pdfExport/                             # «En caso de», indicación y tomas
└── shared/offline/persistPolicy.ts                 # raíz as-needed

frontend/e2e/en-caso-de.spec.ts                     # nuevo
```

**Decisión de Estructura**: aplicación web existente (`backend/` + `frontend/`). El backend se queda dentro de `internal/consultation` (el medicamento es suyo y comparte guardas, bloqueos y lecturas); el frontend agrupa lo nuevo en `features/asNeeded/` y toca puntualmente las pantallas que ya muestran medicamentos (lista en [research.md](research.md) R10).

## Al terminar

- Actualizar `CLAUDE.md`, `backend/CLAUDE.md` (fila de `internal/consultation`, la `0044` en la lista de migraciones) y `frontend/CLAUDE.md`.
- Marcar la entrada del BACKLOG como hecha y anotar lo que queda fuera: el teléfono del hijo registrando, las tomas en el calendario o en la bitácora, el bloque en la tarjeta del inicio.
- **Pendiente del dueño**: probar en un iPhone real (registrar a media noche desde el bloque del hijo) y decidir si el aviso de privacidad cambia.
