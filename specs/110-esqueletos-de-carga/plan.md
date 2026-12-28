# Plan de Implementación: Un solo esqueleto de carga y espacio reservado

**Rama**: `feature/110-esqueletos-de-carga` | **Fecha**: 2026-12-27 | **Especificación**: [spec.md](spec.md)

## Resumen

La ficha del niño muestra un solo esqueleto que cede su lugar de arriba hacia abajo. Una pieza nueva (`RevealRegion`) monta todas
las secciones a la vez, así que las peticiones siguen en paralelo, y las muestra en orden conforme responden. En web se reserva
además el lugar de la barra lateral, que hoy causa la mayor parte del salto. Las demás pantallas usan las mismas formas a través
del marco que ya comparten. Las decisiones están en [research.md](research.md).

## Contexto Técnico

**Lenguaje/Versión**: TypeScript y React, los del proyecto

**Dependencias Principales**: TanStack Query, React Router, Tailwind. Ninguna nueva

**Almacenamiento**: N/A

**Pruebas**: Vitest con Testing Library; Playwright con `scripts/e2e-local.sh`

**Plataforma Objetivo**: PWA en iOS, Android y navegadores de escritorio

**Tipo de Proyecto**: solo frontend; el backend no cambia

**Objetivos de Rendimiento**: desplazamiento acumulado de 0.1 o menos; las mismas peticiones que hoy

**Restricciones**: teléfono y web por separado, claro y oscuro, sin conexión (spec 067), Principio I

**Escala/Alcance**: la ficha, 2 listas y unas 35 pantallas o secciones del [inventario](referencia/inventario.md)

## Verificación de la Constitución

| Principio | Resultado |
|---|---|
| I. Registra, nunca interpreta | Cumple. Las formas no llevan texto, cifras ni colores con significado; se deja de afirmar algo que aún no se sabe |
| II. Privacidad | Cumple. Sin datos nuevos ni peticiones nuevas |
| III. Stack fijo | Cumple. Sin dependencias nuevas |
| IV. Freemium | Cumple. Corrige el «Plan completo» falso del botiquín (FR-010) |
| V. Simplicidad | Cumple. Una pieza de revelado y un juego de formas; ver «Seguimiento de Complejidad» |
| VI. Pruebas | Cumple. La regla de revelado es una función pura con prueba propia, y hay una E2E que mide los saltos |

Vuelta a revisar después del diseño: sin cambios.

## Estructura del Proyecto

### Documentación

```text
specs/110-esqueletos-de-carga/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/revelado.md, contracts/formas.md
├── referencia/inventario.md, formas-telefono.png, formas-web.png
└── tasks.md   # siguiente paso
```

### Código Fuente

```text
frontend/src/shared/ui/skeleton/        # nuevo: formas, RevealRegion, revealState, useReportSettled
frontend/src/shared/ui/                 # PageHeader (alto e inicial), SectionIndex (toque mientras carga)
frontend/src/features/childDetail/      # ChildDetailSkeleton (web y teléfono); secciones que avisan
frontend/src/features/consultations/    # ChildDetailPage usa la región
frontend/src/features/{asNeeded,appointments,supplements,illnessLog,documents,growth,childRecord}/  # avisan que respondieron
frontend/src/features/home/             # AppShell (lugar de la barra), CabinetEntry en la Historia 3
frontend/src/features/{doctors,doctorLink/manage}/   # Historia 2
frontend/src/features/supplements/RoutineFormPage.tsx # RoutinePageFrame: `skeleton` (Historias 2 y 3)
frontend/e2e/cargas.spec.ts             # nuevo
```

**Decisión de Estructura**: las piezas compartidas van en `shared/ui/skeleton/`; la forma de cada pantalla vive con su pantalla.

## Fases

| Fase | Contenido | Entrega |
|---|---|---|
| 1. Base | Formas, `revealState`, `RevealRegion`, lugar de la barra lateral, alto del encabezado | junto con la 2 |
| 2. Historia 1 | La ficha en web y teléfono, el índice, la E2E que mide | PR 1 |
| 3. Historia 2 | Doctores y «Liga para el médico»; `skeleton` en el marco | PR 2 |
| 4. Historia 3 | Las demás pantallas, «Mi día», el perfil compartido, la apertura de la app y el botiquín | PR 3 |
| 5. Cierre | `design-tokens.md`, mapas de `CLAUDE.md`, `FEATURES.md`, `mutator` sobre lo nuevo | con el PR 3 |

Cada fase sigue ub-mode: prueba primero, `crapper` y `dryer`, commits pequeños.

## Riesgos

- **El niño sin datos puede quedar justo arriba de 0.1** en teléfono, porque «Hoy» se encoge y el esqueleto sube. Se mide al
  terminar la Fase 2 (R10).
- **Pruebas que buscan «Cargando»**: 12 archivos unitarios. Se cambian al tocar cada pantalla, no todos a la vez.
- **Secciones ocultas pero montadas**: una prueba que las busque por rol no las encontrará hasta que se muestren. Es lo
  correcto, y obliga a que las pruebas de la ficha respondan todas las secciones.

## Seguimiento de Complejidad

| Añadido | Por Qué Es Necesario | Alternativa Más Simple Rechazada Porque |
|---|---|---|
| Región de revelado con contexto | Doce secciones con consultas propias deben aparecer en orden | Un esqueleto por sección con alto fijo sigue moviendo contenido: el alto real no se conoce |
| Reloj de 3 s | Una sección colgada no debe ocultar las demás | Sin reloj, una petición sin respuesta dejaría la ficha a medias |
