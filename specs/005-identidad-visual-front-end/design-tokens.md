# Sistema visual — PediTrack

Referencia única de color, tipografía y componentes base. Toda pantalla nueva sale de aquí.
Mock de referencia: `PediTrack Front-end.dc.html` (sesión 2026-09-18). El logo de ese mock lo sustituyó la spec 112 (ver «Logo e iconos»).

## Por qué cambió

La paleta anterior era un solo cyan claro sobre blanco: bordes `cyan-100`, badges `cyan-600`, enlaces `cyan-700`, tarjetas blancas con borde `slate-100`. Todo compartía el mismo valor tonal, así que ningún elemento tomaba jerarquía y la interfaz se percibía apagada. El sistema nuevo separa cuatro roles por color y usa la escala tipográfica —no los bordes— para jerarquizar.

## Color

| Token | Valor | Rol |
|---|---|---|
| `--color-ink` | `#04252b` | Base oscura: headers, splash, sidebar, botón de última instancia |
| `--color-ink-soft` | `#0b3b44` | Paneles dentro de superficies oscuras (p. ej. el bloque de OCR) |
| `--color-action` | `#0e7490` | Enlaces, botones secundarios, badges sobre claro |
| `--color-bright` | `#22d3ee` | Acento sobre oscuro, barras de progreso, avatares, borde de campo sugerido |
| `--color-confirmed` | `#047857` | Acción primaria y estado "tomada" con texto blanco |
| `--color-confirmed-soft` | `#d1fae5` | Fondo suave de confirmado con texto `#065f46` |
| `--color-pending` | `#f59e0b` | Estado "sin marcar"; texto encima siempre `#451a03` |
| `--color-pending-soft` | `#fef3c7` | Chip pendiente con texto `#92400e` |
| `--color-canvas` | `#f8feff` | Fondo de pantalla |
| `--color-surface` | `#ffffff` | Tarjetas y modales |
| `--color-hint` | `#ecfeff` / borde `#a5f3fc` | Bloques de sugerencia de OCR y agrupaciones de formulario |

### Colores de medicamento (specs 019 y 022)

El calendario del tratamiento da un color a cada medicamento de la consulta (por su orden: el 1.º `med-1`, …, el 7.º vuelve
a `med-1`). Los usa en los **puntos** de cada día (anillo de 2 px del color, relleno si todas las dosis del día se dieron), en
los círculos con número de la leyenda y de la lista de tomas. Los tres primeros son los del diseño de Claude Design
(`referencia/` de la spec 022); del 4.º al 6.º, la propuesta aprobada por el usuario (2026-09-30).

| Token | Valor | Contraste del número blanco / del punto sobre `#ecfeff` |
|---|---|---|
| `--color-med-1` | `#0e7490` | 5.36 / 5.15 |
| `--color-med-2` | `#7c3aed` | 5.70 / 5.48 |
| `--color-med-3` | `#db2777` | 4.60 / 4.42 |
| `--color-med-4` | `#2563eb` | 5.17 / 4.97 |
| `--color-med-5` | `#475569` | 7.58 / 7.29 |
| `--color-med-6` | `#78350f` | 9.07 / 8.72 |

El rosa `#db2777` es el del diseño: ya no se descartan los rosas (no es un color de alerta médica y se usa como identidad
de un medicamento, nunca para un estado). `--color-med-1` (`#0e7490`) es el mismo valor que `--color-action`: **se deja así** (decisión del 2026-10-02): `action` va en botones y enlaces y `med-1` en puntos y círculos numerados, y el lugar fijo, el número y el nombre lo distinguen. Siguen sin usarse el verde (`confirmed` = «tomada»), el ámbar (`pending` = «por
marcar») y el rojo. Los tres del diseño quedan a ΔE ≈ 8 entre sí en deuteranopía y protanopía: por eso **el color nunca va solo**:
cada punto tiene su **lugar fijo** por medicamento (su posición dice cuál es), la leyenda y la lista llevan el número y el
nombre, y el nombre accesible de cada día lista los medicamentos y si su dosis se dio. En el día elegido (fondo `ink`) los
puntos son cian: relleno `#22d3ee`, vacío `#a5f3fc`.

**Etiqueta de inicio y fin (spec 104).** Al pie de la píldora del día va una etiqueta «Inicio» / «Fin» / «Un día» (la web agrega los
números: «Inicio 1·2») con el color del medicamento (tiras iguales si son varios) y texto blanco 11/15 800 (web 12/18). Contraste del
blanco sobre cada color: 5.36 · 5.70 · 4.60 · 5.17 · 7.58 · 9.07 (todos ≥ 4.5); la etiqueta sobre la píldora `#ecfeff` ≥ 4.42 (≥ 3). En
el día elegido (fondo `#04252b`) el color solo no llega a 3:1 en tres casos, así que la etiqueta lleva un aro de 1.5 px `--color-hint-border`
(`#a5f3fc`, 12.9:1 sobre `#04252b`). La etiqueta no se anuncia: el nombre del día dice el inicio y el fin. El texto «finalizado el …» de la
leyenda del teléfono usa `--color-calendar-note` (`#475569`, 7.58:1 sobre blanco).

Reglas:

- Un solo botón sólido por pantalla (`--color-confirmed`); las acciones secundarias van con contorno `--color-action` de 2 px.
- **Lo elegido va en `--color-action` con texto blanco y una segunda señal** (spec 078; blanco sobre `action` = 5.36:1): segmentados, chips y pastillas de rango se rellenan; las tarjetas de opción llevan borde y punto `action`. La tinta queda para texto, bandas y botones de confirmación, nunca para una opción elegida. Clases en `shared/ui/selection.ts`.
- Texto blanco solo sobre `--color-ink`, `--color-action` y `--color-confirmed`. Nunca sobre `--color-bright` ni `--color-pending` (ahí va tinta oscura).
- Ámbar significa "el padre no lo ha marcado". No existe rojo de alerta médica en la app (Principio I). El único rojo permitido es `red-700` para errores de validación de formulario y la acción destructiva "Quitar" — nunca para datos de salud.
- Tintas de texto sobre superficies de estado: `--color-on-pending` (#451a03) sobre ámbar, `--color-pending-strong` (#92400e) sobre `--color-pending-soft`, `--color-confirmed-strong` (#065f46) sobre `--color-confirmed-soft`.
- Máximo dos superficies de fondo por pantalla: `--color-canvas` y `--color-ink`.

## Tipografía

Figtree (ya cargada en `index.css`), con pesos 400/500/700/800/900.

| Uso | Tamaño | Peso | Tracking |
|---|---|---|---|
| Titular de pantalla | 30–38 px | 900 | `-0.03em` |
| Título de sección | 20 px | 900 | `-0.02em` |
| Nombre en tarjeta | 19–20 px | 800 | `-0.02em` |
| Cuerpo | 16 px | 500 | normal |
| Etiqueta de campo | 13 px | 700 | normal |
| Badge / overline | 12 px | 800 | `0.1em`, mayúsculas |

Formatos: fechas como "15 sep 2026" (`shared/date.ts`, `formatDateShort`; no mostrar `2026-09-15` al usuario), edad larga "5 años 6 meses" y corta "5a 6m" (`shared/age.ts`, `formatAgeLong`/`formatAgeShort`).

Mínimo absoluto de texto: 13 px. Los números de resumen (edad, conteos) van en 34 px peso 900 — la app se lee de un vistazo por tamaño, no por color de borde.

## Componentes base

- **Header de pantalla**: fondo `--color-ink`, esquina inferior recta, contiene volver / logo / título. (El avatar de inicial del hijo en el header no se implementó; solo aparece en las tarjetas y en la barra lateral.) Se usa siempre `AppHeader`, no se rearma a mano. En la vista de un hijo: eyebrow = "Nombre Apellido · fecha de nacimiento", titular = su edad ("5 años 6 meses"), y con la barra lateral visible (escritorio) el encabezado es **claro** como en el mock — titular en tinta sobre el fondo, eyebrow en `--color-action`, sin fila del logo — y el botón "Nueva consulta" va siempre en la esquina superior derecha, de 151 × 48 px (texto 15 px/800, radio 16 px): a la derecha del titular con la barra lateral, y frente al logo sin ella (móvil y anchos menores a 900 px). Nunca a todo lo ancho. La barra lateral mide `clamp(240px, 28vw, 348px)` (348 px en el marco de 1240 px del mock), sin etiqueta "Tus hijos" visible.
- **Tarjeta**: `--color-surface`, radio 20–22 px, sombra `0 8px 20px rgba(4,37,43,0.07)`, padding 20–22 px. Sin borde gris.
- **Tarjeta de consulta**: la misma, con barra de acento izquierda de 5 px — `--color-bright` para la más reciente, `#cffafe` para las anteriores.
- **Campo de formulario**: radio 14 px, borde 1.5 px `#cbd5e1`; enfocado o con valor confirmado, borde 2 px `--color-ink`; sugerido por OCR, borde 2 px `--color-bright`.
- **Chip de toma**: radio 12 px, alto mínimo 44 px. Tomada: `--color-confirmed` + blanco. Pendiente: `--color-pending-soft` + borde ámbar. Futura: `#f1f5f9` + `#475569` (con `#64748b` el contraste es 4.34:1 y no llega a 4.5:1).
- **Modal**: radio 24 px, padding 28 px, encabezado con título 24 px/900 y botón de cierre (X) con área táctil de 44 px, acciones alineadas a la derecha (contorno + sólido). El de límite del plan (spec 034) lleva franja superior `ink` con el overline «Plan completo» en `bright` y el título en blanco (el ámbar significa «por marcar» en las tomas, no una alerta del plan); su sólido es `confirmed` y el foco inicial va en «Ahora no».
- **Vacío / agregar**: contorno punteado 2 px `#67e8f9`, radio 22 px, texto 15 px/800 en `--color-action`.

## Detalle del hijo (mock de escritorio)

Tres tarjetas de resumen, columna de consultas y panel a la derecha: *Tomas de hoy* en ámbar (`--color-pending` con texto `--color-on-pending`; verde suave `--color-confirmed-soft` cuando todas están marcadas), *Consultas* en blanco ("desde AAAA") y *Tratamiento activo* en `--color-ink` (overline y nota en `--color-bright`, nombre en blanco 22 px/900). El panel *Tomas de hoy* es una tarjeta con filas de 44 px: hora + medicamento y un chip de 30 px ("Marcar": `--color-pending-soft` con borde ámbar y texto `--color-pending-strong`; "Tomada": `--color-confirmed` con texto blanco). Se implementa en `features/consultations/` (`SummaryCard`, `TodayDosesPanel`). Detalle funcional: `specs/006-resumen-detalle-hijo/`.

## Logo e iconos

Desde la spec 112 (contrato en `specs/112-rediseno-sitio/contracts/logo.md`). El dibujo vive en `logoShape.ts`, idéntico en `frontend/src/shared/ui/` y `site/src/ui/`.

- **Marca**: cápsula con cara (dos ojos y sonrisa), partida en dos mitades y girada -20°, sobre una placa de 64×64 con radio 18.
- **Sobre superficies del tema** (`variant="light"` en la app; el encabezado del sitio): placa `--color-brand-tile` y mitad de abajo `--color-brand-half` (tinta y cian; en el tema oscuro de la app, cian y verde). Mitad de arriba blanca y cara `--color-on-bright`.
- **Sobre fondos oscuros en los dos temas** (`variant="dark"`; el pie del sitio): placa `--color-bright` y mitad `--color-confirmed`.
- **Nombre**: «PediTrack» como trazo de Bagel Fat One (`WORDMARK`), de un solo color, el del texto que lo contiene; alto = letra × 0.878. Nunca se escribe con la letra de la página ni en dos tonos.
- **Iconos** (versión de placa cian, generados con `npm run brand` en `site/`): `favicon.svg` (cápsula más grande, sin sonrisa), `icon-192.png`, `icon-512.png`, y con el cian hasta el borde `apple-touch-icon.png` e `icon-maskable-512.png`.
- `theme_color` y `background_color` del manifest: `#04252b`.
- Dónde aparece: el header de la app, la pantalla de registro, la barra lateral y el icono/splash; no se repite dentro del contenido de las pantallas.

## Colores de apoyo (tokens)

Eran literales (`text-[#…]`) repartidos por las pantallas; desde el refactor 028 son tokens de `@theme` con **los mismos valores** y `noColorLiterals.test.ts` impide volver a escribir uno en una clase. Una pantalla nueva los usa por su nombre; si necesita un tono nuevo, se agrega a `index.css` y a esta tabla.

| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `--color-bright-soft` | `#67e8f9` | cian claro: textos y bordes sobre tinta, borde del bloque del hijo | — |
| `--color-hint-edge` | `#cffafe` | borde fino de las superficies `hint` y pista de las barras de progreso (nunca texto: el texto claro sobre la banda es `on-band-soft`) | — |
| `--color-body` | `#1f3d44` | texto corrido sobre superficie | — |
| `--color-ink-muted` | `#62909d` | edad inactiva en la barra lateral (el mock da `#5b8b94`: 4.3:1, bajo el mínimo) | 4.60:1 sobre `--color-ink` |
| `--color-ink-edge` | `#0b5763` | borde punteado sobre tinta («+ Agregar hijo» de la barra lateral) | — |
| `--color-on-pending-muted` | `#613102` | texto secundario sobre ámbar (`SummaryCard`) | 5.02:1 sobre `#f59e0b` |
| `--color-mint` | `#a7f3d0` | verde menta: avatar de hijo y borde del aviso de éxito | — |
| `--color-calendar-muted` | `#64748b` | días de la semana y días fuera del tratamiento | 4.76:1 sobre blanco |
| `--color-calendar-text` | `#334155` | texto de la tarjeta «Cómo leer el calendario» | — |
| `--color-calendar-name` | `#1e293b` | nombres de medicamento en la leyenda del calendario | — |
| `--color-calendar-note` | `#475569` | «finalizado el …» de la leyenda del teléfono (spec 104) | 7.58:1 sobre blanco |
| `--color-muted` | `#475569` | títulos de fila, «Próxima» y vacíos del inicio (spec 055) | 7.58:1 sobre blanco |
| `--color-print-muted` | `#555555` | vista del médico impresa (spec 105): etiquetas, metadatos y pie sobre papel | 7.46:1 sobre blanco |
| `--color-print-rule` | `#8a8a8a` | vista del médico impresa: filetes finos entre filas | — |
| `--color-skel` | `#e2eef0` | esqueletos de carga del inicio (spec 055) | — |
| `--color-on-pending-chip` | `#78350f` | texto del chip «por marcar» del inicio (spec 055) | 8.9:1 sobre `--color-pending-soft` |
| `--color-pending-dot` | `#b45309` | anillo del chip «por marcar» (decorativo, el texto dice el estado) | — |
| `--color-line` | `#cfe8ec` | borde de las tarjetas de Crecimiento (spec 065) | — |
| `--color-curve` | `#869ca3` | curvas de la OMS y eje X de la gráfica de crecimiento (solo líneas) | — |
| `--color-grid` | `#e2eef0` | rejilla horizontal de la gráfica de crecimiento | — |
| `--color-field-edge` | `#6b8f97` | borde de campo del formulario de medidas (spec 065) | 3.6:1 sobre blanco (componente) |
| `--color-error` | `#b91c1c` | error de formulario y «Quitar» en Crecimiento (el `red-700` de Tailwind v4 con su valor exacto) | 6.47:1 sobre blanco |

Los tres tonos pizarra del calendario llevan el valor **exacto** del diseño (spec 022): los `slate-500/700/800` de Tailwind v4 son oklch y salen 2–3 niveles distintos. `#451a03` (texto sobre ámbar, y fondo del botón de `TodayDosesBlock`) ya era `--color-on-pending`; `#065f46`, `--color-confirmed-strong`; `#92400e`, `--color-pending-strong`; `#a5f3fc`, `--color-hint-border`. El logo de Google (`GoogleSignupButton`) conserva los colores de su marca.

## Recetas de implementación (Tailwind v4)

Las clases exactas que ya usan las pantallas. Viven en `frontend/src/shared/ui/formStyles.ts` (`fieldAuth`, `fieldCompact`, `fieldModal`, `fieldMedication`, `fieldMultiline`, `fieldProposed`, `fieldBorder`, `labelClass`, `errorClass`): una pantalla nueva las importa de ahí, no las reinventa ni las copia. Los radios y el relleno **difieren a propósito** entre los mocks (registro móvil 16 px, web 12 px, modal 14 px), por eso hay variantes con nombre y no un solo campo; `formStyles.test.ts` fija las clases de cada una. Los placeholders van en `slate-500` como mínimo: `slate-400` sobre blanco da ~2.6:1.
Los tokens se usan como utilidades: `bg-ink`, `text-action`, `bg-confirmed`, `bg-canvas`, `bg-surface`, `border-hint-border`, etc.

| Pieza | Clases |
|---|---|
| Campo | las variantes de `formStyles.ts`; en esencia `min-h-11 w-full min-w-0 rounded-[14px] border-[1.5px] border-field-border bg-surface px-4 text-base font-medium text-ink placeholder:text-placeholder focus:border-2 focus:border-ink focus:outline-none` (radio y relleno vertical según la variante) |
| Campo sugerido por OCR | mismo, con `border-2 border-bright` en lugar del borde gris |
| Etiqueta de campo | `mb-1.5 block text-[13px] font-bold text-ink` (y `font-medium text-placeholder` para "opcional") |
| Error de campo | `mt-1.5 block text-sm font-semibold text-error` |
| Overline | `text-xs font-extrabold uppercase tracking-[0.1em] text-action` |
| Botón sólido (uno por pantalla) | `min-h-11 cursor-pointer rounded-2xl bg-confirmed px-8 py-3.5 text-base font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50` |
| Botón con contorno | `min-h-11 cursor-pointer rounded-2xl border-2 border-action px-5 py-2.5 text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint` |
| Tarjeta | `rounded-3xl bg-surface p-5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]` |
| Tarjeta de resumen | `SummaryCard` (`features/consultations/`): overline + número de 34 px/900 |
| Vacío / agregar | `rounded-3xl border-2 border-dashed border-hint-border px-5 py-5 text-base font-extrabold text-action hover:bg-hint` |
| Header | `<AppHeader eyebrow title action>` de `shared/ui/` |
| Pantalla con sesión | envolver en `<AppShell activeChildId>` (agrega la barra lateral desde 900 px) |

Además de los colores: hover con `transition-colors duration-200`, `cursor-pointer` en todo lo clicable, foco visible, mínimo 44 px de alto en todo control (FR-009), contraste ≥ 4.5:1 (FR-008), sin scroll horizontal de 320 a 1920 px.

## Modo oscuro (spec 107)

La app sigue el tema del dispositivo (y, desde la fase 4, la elección de «Mi cuenta»). No hay mock: la paleta es propuesta propia,
aprobada por el dueño el 2026-12-13 (`specs/107-modo-oscuro/research.md`, R6).

**Regla (FR-001): nunca `dark:`, nunca colores de la paleta de Tailwind (`slate-600`, `emerald-800`, `bg-white`…), nunca un hex en
una clase: siempre tokens de `@theme`.** `shared/ui/noColorLiterals.test.ts` lo vigila. Un color nuevo se agrega a `@theme` con su
valor claro y su valor oscuro, y a la tabla de abajo; una pantalla nueva queda oscura sin hacer nada más.

**Mecanismo.**

- `public/theme-boot.js` (externo y síncrono en el `<head>`, antes de `boot-guard.js`) pone `<html data-theme="light|dark">` antes
  del primer cuadro: lee la clave `peditrack.theme` de `localStorage` (`light` | `dark`; ausente o cualquier otra cosa = el tema del
  dispositivo, `prefers-color-scheme`); ante cualquier error, claro.
- `shared/theme/useTheme.ts` (`ThemeSync`, montado una vez en `main.tsx`) mantiene `data-theme` cuando cambia el tema del sistema.
- `src/index.css` redefine los tokens en `@media screen { :root[data-theme='dark'] { … color-scheme: dark } }`. El CSS **solo**
  mira `data-theme`. Al imprimir (`@media print`) aplican siempre los valores claros; `print-muted` y `print-rule` no tienen valor oscuro.
- `shared/theme/darkPalette.test.ts` lee ese bloque y mide cada pareja con la fórmula de WCAG (texto ≥ 4.5:1; controles y gráficas ≥ 3:1).

**Un token, un papel.** Redefinir un token cambia todos sus usos; por eso un color que sirve de relleno **y** de texto se divide:
`band` (relleno oscuro de encabezados y barra; `ink` es solo texto), `on-action`/`on-action-soft` (texto sobre `bg-action`),
`on-med` (sobre `bg-med-*`), `on-error` (sobre `bg-error`), `on-band` y `on-band-soft` (texto sobre `band`), `label` (etiquetas),
`field-border`, `error-soft`, `error-on-band`, `confirmed-hover` (hover del botón sólido). `text-white` queda solo sobre `band`,
`confirmed` e `ink-soft`, oscuros en los dos temas. `text-hint-border`, `text-hint-edge`, `text-ink-soft` y `bg-confirmed-strong` están prohibidos.

**Paleta oscura y contrastes medidos.**

| Token | Claro (hoy) | Oscuro | Contraste medido en oscuro |
|---|---|---|---|
| `ink` (texto) | `#04252b` | `#e6f6f8` | 12.82 sobre `surface` · 16.03 sobre `canvas` · 11.12 sobre `hint` |
| `band` *(nuevo)* | — (`#04252b`) | `#0b3b44` | blanco 12.19 · `bright` 6.74 |
| `ink-soft` | `#0b3b44` | `#145361` | blanco 8.61 |
| `action` | `#0e7490` | `#22d3ee` | 7.88 sobre `surface` · 9.86 sobre `canvas` · 6.84 sobre `hint` |
| `on-action` *(nuevo)* | — (`#ffffff`) | `#04252b` | 8.91 sobre `action` |
| `bright` | `#22d3ee` | `#22d3ee` | 6.74 sobre `band` |
| `bright-soft` | `#67e8f9` | `#67e8f9` | 8.41 sobre `band` |
| `confirmed` | `#047857` | `#047857` | blanco 5.48 (borde vs `surface` 2.60, ver R2) |
| `confirmed-hover` *(nuevo)* | — (`#065f46`) | `#065f46` | blanco 7.68 |
| `confirmed-soft` | `#d1fae5` | `#073d30` | — |
| `confirmed-strong` | `#065f46` | `#a7f3d0` | 9.52 sobre `confirmed-soft` |
| `pending` | `#f59e0b` | `#f59e0b` | `on-pending` 6.97 · 6.63 vs `surface` |
| `pending-soft` | `#fef3c7` | `#3a2806` | — |
| `pending-strong` | `#92400e` | `#fcd34d` | 9.80 sobre `pending-soft` |
| `on-pending` | `#451a03` | `#451a03` | 6.97 sobre `pending` |
| `on-pending-muted` | `#613102` | `#613102` | 5.02 sobre `pending` |
| `on-pending-chip` | `#78350f` | `#fde68a` | 11.35 sobre `pending-soft` |
| `pending-dot` | `#b45309` | `#f59e0b` | 6.63 vs `surface` |
| `canvas` | `#f8feff` | `#011b20` | — |
| `surface` | `#ffffff` | `#0a2f37` | — |
| `hint` | `#ecfeff` | `#0c3a42` | — |
| `hint-border` | `#a5f3fc` | `#33899a` | 3.52 vs `surface` |
| `hint-edge` | `#cffafe` | `#1d5763` | corregido en la revisión de la fase 3: es borde y fondo de pista de progreso, no texto. `action` encima: 4.48 (3 mínimo); 1.76 vs `surface` (borde sutil). Con `#cffafe` la barra «0 de 12 tomas» se leía llena |
| `on-band-soft` *(nuevo, fase 3)* | `#cffafe` | `#cffafe` | texto claro sobre `band` (los dos únicos `text-hint-edge`): 10.89 |
| `body` | `#1f3d44` | `#c3dde2` | 10.01 sobre `surface` |
| `muted` | `#475569` | `#9db8bf` | 6.81 sobre `surface` · 5.91 sobre `hint` |
| `placeholder` | `#64748b` | `#8aa3ab` | 5.36 sobre `surface` |
| `ink-muted` | `#62909d` | `#8fb5bf` | 5.53 sobre `band` |
| `ink-edge` | `#0b5763` | `#3a8f9d` | 3.25 sobre `band` (borde punteado) |
| `mint` | `#a7f3d0` | `#a7f3d0` | — |
| `calendar-muted` | `#64748b` | `#9db0bd` | 6.36 sobre `surface` · 5.52 sobre `hint` |
| `calendar-text` | `#334155` | `#c9d6dd` | 9.59 |
| `calendar-name` | `#1e293b` | `#e2eaef` | 11.70 |
| `calendar-note` | `#475569` | `#a9bcc6` | 7.25 |
| `skel` | `#e2eef0` | `#14424b` | — |
| `line` | `#cfe8ec` | `#1d4a53` | — |
| `curve` | `#869ca3` | `#6f8f97` | 4.10 vs `surface` |
| `grid` | `#e2eef0` | `#1d4650` | — |
| `field-edge` | `#6b8f97` | `#5f8790` | 3.63 vs `surface` |
| `field-border` *(nuevo)* | — (`#cbd5e1`) | `#5f8790` | 3.63 vs `surface` |
| `disabled-edge` | `#cbd5e1` | `#3d5c64` | — |
| `disabled` | `#f1f5f9` | `#123840` | texto `muted` 6.03 |
| `error` | `#b91c1c` | `#fca5a5` | 7.50 sobre `surface` · 9.39 sobre `canvas` |
| `error-soft` *(nuevo)* | — (`#fff1f2`) | `#3b1416` | `error` encima: 5.89 claro · 8.53 oscuro |
| `on-error` *(nuevo, fase 2)* | — (`#ffffff`) | `#450a0a` | 6.47 claro · 8.51 oscuro sobre `error` (botón «Quitar»/«Eliminar» relleno) |
| `error-on-band` *(nuevo, fase 2)* | `#fecaca` | `#fecaca` | 11.13 claro · 8.42 oscuro sobre `band` (aviso de error en el panel oscuro de la foto) |
| `doc-tile-from` / `doc-tile-to` | `#dbe9ee` / `#eef5f7` | `#0f3a43` / `#0b3038` | — |
| `print-muted` / `print-rule` | `#555555` / `#8a8a8a` | sin cambio (solo papel) | — |
| `med-1` | `#0e7490` | `#22d3ee` | 6.84 sobre `hint` |
| `med-2` | `#7c3aed` | `#a78bfa` | 4.54 sobre `hint` · 4.48 sobre `band` |
| `med-3` | `#db2777` | `#f472b6` | 4.67 |
| `med-4` | `#2563eb` | `#60a5fa` | 4.86 |
| `med-5` | `#475569` | `#94a3b8` | 4.82 |
| `med-6` | `#78350f` | `#d6a35c` | 5.44 |
| `on-med` *(nuevo)* | — (`#ffffff`) | `#04252b` | 5.91–8.91 sobre los seis |
| `on-band` *(nuevo, fase 3)* | `#a5f3fc` | `#a5f3fc` | texto secundario sobre `band` (antes `text-hint-border`, que en oscuro es un borde: `#33899a`) |
| `label` *(nuevo, fase 3)* | `#0b3b44` | `#c3dde2` | etiquetas de campo y textos de apoyo (antes `text-ink-soft`, que es relleno): 10.01 sobre `surface` |
| `on-action-soft` *(nuevo, fase 3)* | `#cffafe` | `#0b3b44` | edad del hijo elegido en la barra, sobre `bg-action` |

**Desviaciones aprobadas.**

1. El verde `confirmed` no cambia en oscuro: su relleno se distingue de la tarjeta con 2.60:1 (el texto blanco encima da 5.48:1).
2. La banda `band` (`#0b3b44`) contra el fondo `canvas` (`#011b20`) da 1.46:1: se distingue por su tono y su borde, no es texto ni control.
3. La paleta es propia, sin mock: si el dueño pide uno, manda el mock salvo los mínimos de contraste.
