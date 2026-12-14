# Plan de Implementación: Modo oscuro

**Rama**: `feature/107-modo-oscuro` | **Fecha**: 2026-12-13 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/107-modo-oscuro/spec.md`

## Resumen

La app sigue el tema oscuro del dispositivo y deja elegir «Como el teléfono» / «Claro» / «Oscuro» en «Mi cuenta». Se
construye **redefiniendo los tokens de color** en un bloque `:root[data-theme="dark"]` de `index.css` (R1), no con
`dark:` clase por clase. Para eso:

1. Se separan los tres usos dobles con tokens nuevos: `band` (fondo oscuro), `on-action` y `on-med` (R2).
2. Se pasan a tokens las clases de la paleta de Tailwind que hoy quedan fijas (`slate`, `red`, `emerald`…), con una
   prueba que impide volver a escribirlas (R3).
3. Un script de arranque pone el tema antes del primer cuadro, y un hook `useTheme` lo mantiene (R4, R5).

En claro la app se ve igual que hoy, salvo diferencias invisibles en tonos pizarra (R3). Lo impreso y el PDF siguen
en claro. **La paleta oscura de [research.md](research.md#r6--paleta-oscura-aprobada-por-el-dueño-el-2026-12-13) (R6) la aprobó
el dueño el 2026-12-13, con el verde `confirmed` sin cambios.**

## Contexto Técnico

**Lenguaje/Versión**: TypeScript 5 + React 19 (frontend). Sin cambios en el backend.

**Dependencias Principales**: Tailwind CSS 4.3 (tokens en `@theme`), vite-plugin-pwa 1.3 (manifiestos propios en
`public/`), `@axe-core/playwright` 4.14 (ya instalado). No se agrega ninguna dependencia.

**Almacenamiento**: `localStorage` del dispositivo, clave `peditrack.theme`. Sin base de datos ni migración.

**Pruebas**: Vitest + Testing Library (unidad, >90 %), Playwright con axe (E2E a 390 y 1280 px, emulando
`colorScheme`).

**Plataforma Objetivo**: PWA en iOS Safari 16.4+, Chrome Android y navegadores de escritorio.

**Tipo de Proyecto**: aplicación web (solo cambia `frontend/`).

**Objetivos de Rendimiento**: el tema correcto desde el primer cuadro; un cambio de tema se refleja en < 1 s
(SC-003). Cambiar variables CSS no vuelve a montar nada.

**Restricciones**: la CSP no admite scripts en línea (por eso `theme-boot.js` es un archivo externo); el contraste es
de 4.5:1 en texto y 3:1 en controles y gráficas; se mantiene el Principio I.

**Escala/Alcance**: unas 1 800 clases con tokens que cambian solas, ~250 clases de la paleta de Tailwind que pasan a
tokens, 62 `bg-ink` → `bg-band`, ~45 textos sobre `bg-action` o `med-*` → `on-action` / `on-med`.

## Verificación de la Constitución

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Registra, nunca interpreta | Los colores mantienen su significado (verde = tomada, ámbar = por marcar, rojo solo en errores de formulario y «Quitar»). No se agrega ningún color ni texto sobre datos de salud. | ✅ |
| II. Privacidad | La elección vive en el dispositivo y no se manda al servidor ni a terceros. No toca datos de salud. | ✅ |
| III. Stack fijo | React + Tailwind existentes, sin dependencias nuevas. | ✅ |
| IV. Freemium disciplinado | Disponible en todos los planes: es accesibilidad, no una función de pago. | ✅ |
| V. Simplicidad | Un bloque de variables en lugar de `dark:` en cada clase; sin sincronizar con la cuenta. | ✅ |
| VI. Cobertura | Pruebas unitarias del hook, del selector y del contraste de la paleta; E2E en oscuro con axe a 390 y 1280 px. | ✅ |
| Convención: web y móvil separados | El selector «Apariencia» tiene diseño de teléfono y de web (`useIsDesktop`); los E2E corren en los dos. | ✅ |
| Convención: mocks | No hay mock del modo oscuro: la paleta de R6 la aprobó el dueño el 2026-12-13; si llega un mock de Claude Design, manda. | ✅ paleta aprobada por el dueño (2026-12-13) |

Sin violaciones que justificar. **Re-verificación tras el diseño (Fase 1)**: sin cambios. El contrato
([contracts/ui-theme.md](contracts/ui-theme.md)) no agrega endpoints ni datos de salud.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/107-modo-oscuro/
├── spec.md
├── plan.md              # este archivo
├── research.md          # decisiones R1–R7 y la paleta oscura (R6)
├── data-model.md        # preferencia de tema y paleta
├── quickstart.md        # cómo validar a mano y con pruebas
├── contracts/
│   └── ui-theme.md      # data-theme, clave de localStorage, useTheme, selector
├── checklists/requirements.md
└── tasks.md             # lo crea /speckit-tasks
```

### Código Fuente (raíz del repositorio)

```text
frontend/
├── index.html                          # <script src="/theme-boot.js"> síncrono en el <head>
├── public/theme-boot.js                # nuevo: pone data-theme antes del primer cuadro
├── src/
│   ├── index.css                       # tokens nuevos en @theme + bloque oscuro en @media screen
│   ├── shared/theme/                   # nuevo: themePreference.ts (leer/guardar), useTheme.ts
│   ├── shared/ui/selection.ts          # selectedFill usa text-on-action
│   ├── shared/ui/formStyles.ts         # slate/red → field-border, placeholder, error
│   ├── shared/ui/Logo.tsx              # fill hex → clases con tokens
│   ├── shared/ui/noColorLiterals.test.ts   # se amplía a la paleta de Tailwind
│   ├── shared/theme/darkPalette.test.ts    # nuevo: contraste de cada pareja de R6
│   ├── features/account/               # tarjeta «Apariencia» (teléfono y web) en AccountPage
│   └── features/**                     # bg-ink → bg-band; slate/red/emerald → tokens; text-white sobre action/med → on-*
└── e2e/modo-oscuro.spec.ts             # nuevo: flujos críticos en oscuro con axe, elección y carga sin destello

specs/005-identidad-visual-front-end/design-tokens.md   # tabla «Modo oscuro» (FR-001) y los tokens nuevos
FEATURES.md, frontend/CLAUDE.md, BACKLOG.md             # entrada de la spec, mapa de shared/theme, quitar la entrada del backlog
```

**Decisión de Estructura**: aplicación web. Solo cambia `frontend/` y los documentos. El backend, los manifiestos, el
PDF (`features/pdfExport/`) y `site/` no se tocan.

## Fases de implementación (para `/speckit-tasks`)

1. **Base**: tokens nuevos (`band`, `on-action`, `on-med`, `field-border`, `error-soft`, `confirmed-hover`) **con su
   valor claro igual al de hoy**, y migración de las clases (R2, R3) con la prueba ampliada. En claro la app se ve
   igual, y los E2E existentes son la red de seguridad.
2. **P1, seguir al sistema**: el bloque oscuro de `index.css`, `theme-boot.js`, `useTheme` (cambio del sistema en
   vivo), el logo con tokens, `darkPalette.test.ts` y la tabla de `design-tokens.md`.
3. **P2, elegir el tema**: la tarjeta «Apariencia» en `/cuenta` (teléfono y web), guardar la elección y avisar a las
   otras pestañas.
4. **P3, el resto de las pantallas**: revisar la vista del hijo, «Tomada», el primer uso, el acceso y el registro, la
   vista del médico en pantalla y su impresión en claro.
5. **Cierre**: `e2e/modo-oscuro.spec.ts` en los tres navegadores, `crapper`/`dryer` por fase, `mutator` al final
   sobre los archivos nuevos, y los documentos (`FEATURES.md`, `frontend/CLAUDE.md`, `BACKLOG.md`).

## Seguimiento de Complejidad

No hay violaciones de la constitución que justificar.
