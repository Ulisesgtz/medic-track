# Plan de Implementación: Inicio y fin visibles en el calendario del tratamiento

**Rama**: `feature/104-calendario-inicio-fin` | **Fecha**: 2026-12-08 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/104-calendario-inicio-fin/spec.md`

## Resumen

El calendario del detalle de la consulta vuelve a mostrar dónde empieza y termina cada medicamento, con el Turno 2 de
Claude Design (`referencia/`): una etiqueta «Inicio» / «Fin» / «Un día» en el color del medicamento al pie de la píldora
(tiras si varios comparten tipo; números en la web), filas que crecen por semana, aro claro en el día elegido, nombre
accesible con el orden del mock, una tarjeta del día elegido **siempre** (reemplaza al título «Tomas de…»), la leyenda del
teléfono con «finalizado el …» y tres filas nuevas en «Cómo leer el calendario». Solo frontend: la regla se calcula con
funciones puras en `treatmentDays.ts` sobre lo que el detalle ya trae; el único cambio de regla es que el fin de un
medicamento finalizado es el día en que se finalizó (R2). Las medidas del mock que difieren del calendario de hoy se
aplican (R6).

## Contexto Técnico

**Lenguaje/Versión**: TypeScript 6 + React 19 (frontend PWA)

**Dependencias Principales**: Vite 8, Tailwind v4 (`@theme` en `src/index.css`), TanStack Query (datos del detalle, sin cambio)

**Almacenamiento**: N/A (nada se guarda; todo es derivado)

**Pruebas**: Vitest + Testing Library (unitarias, cobertura > 90 %); Playwright (E2E a 390 y 1280 px, con `scripts/e2e-local.sh`)

**Plataforma Objetivo**: PWA en iPhone/Android (390 y 360 px) y web de escritorio (≥ 900 px = web, `useIsDesktop`)

**Tipo de Proyecto**: aplicación web (backend Go + frontend React); esta spec toca solo `frontend/`

**Objetivos de Rendimiento**: el calendario se dibuja con el detalle, sin peticiones nuevas; un mes con 6 medicamentos sin
saltos visibles al cambiar de semana/mes

**Restricciones**: el mock manda (medidas, textos, colores); contraste ≥ 4.5:1 texto y ≥ 3:1 marcas; sin rojo/verde/ámbar
(Principio I); diseño de teléfono y de web separados; sin conexión se ve igual que hoy (spec 067)

**Escala/Alcance**: 1 pantalla (detalle de la consulta), ~5 componentes, 1 módulo de reglas; 0 endpoints, 0 migraciones

## Verificación de la Constitución

| Principio | Estado | Nota |
|---|---|---|
| I. Registra, nunca interpreta | ✅ | «Inicio»/«Fin» son datos de lo registrado; sin colores de alerta ni consejos. Los textos nuevos pasan por las pruebas de redacción existentes |
| II. Privacidad | ✅ | Nada sale del dispositivo; sin endpoints ni registros nuevos |
| III. Stack fijo | ✅ | React PWA, Tailwind |
| IV. Freemium | ✅ | Sin cambio: el calendario se ve en cualquier plan, como hoy |
| V. Simplicidad | ✅ | Funciones puras sobre el `role` que ya existe; sin datos nuevos |
| VI. Pruebas | ✅ | Unitarias > 90 % del código nuevo; E2E de teléfono y web con `scripts/e2e-local.sh`; ub-mode (crapper/dryer por fase, mutator al final) |

Sin violaciones; no hace falta «Seguimiento de Complejidad». Re-verificado tras la Fase 1: sin cambios.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/104-calendario-inicio-fin/
├── spec.md
├── plan.md                 # este archivo
├── research.md             # R1–R9: reglas, fin finalizado, nombre accesible, diferencias con el mock
├── data-model.md           # rango, etiqueta, alto de fila, nombre accesible, día elegido, leyenda
├── quickstart.md           # escenarios de validación
├── contracts/ui-calendario.md
├── checklists/requirements.md
├── referencia/             # mock del Turno 2 (handoff de Claude Design), sin tocar
└── tasks.md                # /speckit-tasks
```

### Código Fuente

```text
frontend/src/
├── index.css                                   # alias --color-calendar-note (#475569) — R5
└── features/consultations/
    ├── treatmentDays.ts                        # rango con endedAt (R2); labelsOn, rowLabelCount, pillHeight,
    │                                           # labelText, dayName (R3), weekdayShortDay (R4), selectedDayRows
    ├── treatmentDays.test.ts
    ├── TreatmentCalendar.tsx                   # etiquetas, alto por fila, aro en elegido, píldora en día de fin
    │                                           # sin tomas, encabezado web y medidas del mock (R6)
    ├── TreatmentCalendar.test.tsx
    ├── CalendarDayLabels.tsx (+ .test.tsx)     # la pila de etiquetas de una píldora (nuevo)
    ├── PhoneMedLegend.tsx (+ .test.tsx)        # leyenda del teléfono con «finalizado el …» (nuevo)
    ├── SelectedDayCard.tsx (+ .test.tsx)       # tarjeta del día elegido (nuevo; reemplaza el <h3>)
    ├── CalendarLegendCard.tsx (+ .test.tsx)    # filas nuevas y medidas del mock
    ├── consultationDetailText.ts (+ .test.ts)  # textos nuevos; dayTitle deja de usarse en la página
    ├── ConsultationDetailPage.tsx              # orden: calendario → leyenda (teléfono) → tarjeta del día → tarjetas
    └── ConsultationDetailPage.test.tsx
frontend/e2e/
├── calendario-tratamiento.spec.ts              # nombres del día, etiquetas, tarjeta del día (390 y 1280)
├── detalle-consulta-web.spec.ts                # «Cómo leer el calendario»
└── detalle-consulta-movil.spec.ts              # leyenda del teléfono
specs/005-identidad-visual-front-end/design-tokens.md   # etiquetas, alias de color, contraste sobre tinta
FEATURES.md, frontend/CLAUDE.md, BACKLOG.md             # entrada de la 104, mapa, quitar el pendiente de «Diseño»
```

**Decisión de Estructura**: todo dentro de `features/consultations/`, donde ya viven el calendario y sus reglas. Los
componentes nuevos son pequeños y separados para mantener CRAP < 10 y pruebas enfocadas.

## Fases de implementación (para `/speckit-tasks`)

1. **Reglas** (TDD, `treatmentDays.ts`): rango con `endedAt` (R2) y sus efectos en `treatmentSpan`/resumen; `labelsOn`,
   `rowLabelCount`, `pillHeight`, `labelText`, nombre accesible (R3), `weekdayShortDay`, filas del día elegido.
2. **Calendario** (US1, US2): etiquetas con tiras y aro, alto por fila en semana y mes, píldora del día de fin sin tomas,
   medidas del mock (R6 #1–#11), encabezado web con flechas a la izquierda.
3. **Tarjeta del día y leyenda del teléfono** (US3 parte teléfono, US4): `SelectedDayCard`, `PhoneMedLegend`, orden en la página.
4. **«Cómo leer el calendario»** (US3 parte web): filas nuevas y medidas (R6 #12–#14).
5. **E2E y comparación con el mock** a 390, 360 y 1280 px; lista de desviaciones restantes.
6. **Documentación**: `design-tokens.md`, `FEATURES.md`, `frontend/CLAUDE.md`, `BACKLOG.md`; `mutator` sobre los archivos nuevos.

## Desviaciones — aprobadas por el dueño el 2026-12-08

1. **Nombre accesible** (R3): además del texto del mock, se conserva al final el estado de las tomas del día
   («· 1 Amoxicilina (sin dar)…»), para no dejar el relleno de los puntos solo en lo visual.
2. **Título del día elegido** (R4): «Lunes 19 oct» del mock reemplaza a «Tomas del 20 de octubre»; si es hoy,
   «Hoy · lunes 19 oct» (el mock no dibuja ese caso).
3. **Área táctil a 360 px** (spec, Supuestos): 41.1 × 56 px, ya es así hoy y el mock la conserva.
4. **Fin de un medicamento finalizado** (R2): pasa al día en que se finalizó también en el resumen «Terminado el …».
