# Investigación: Modo oscuro (spec 107)

Fuentes: mapa de `Explore` del 2026-12-13 sobre `frontend/` (tokens, clases de color, Clerk, impresión, E2E), conteos
con `grep` de la sesión principal y la documentación vigente de Tailwind v4 (Context7, «dark mode» y «theme
variables»). Los contrastes se midieron con la fórmula de WCAG 2.x (luminancia relativa).

## Estado de partida

- `frontend/src/index.css` declara **48 tokens** `--color-*` en `@theme` y `body { @apply bg-canvas text-ink }`. No hay
  `dark:`, `prefers-color-scheme`, `color-scheme` ni `@custom-variant` en ningún lado.
- `index.html` y los dos manifiestos (`manifest.webmanifest`, `manifest-hijo.webmanifest`) usan `#04252b` como
  `theme-color` / `background_color`.
- **No se usa ningún componente visual de Clerk** (`SignIn`, `UserButton`…): el acceso y el registro son pantallas
  propias con los hooks de Clerk. No hay nada de Clerk que tematizar.
- El PDF del historial (`features/pdfExport/`, `@react-pdf/renderer`) tiene sus propias constantes de color y no lee
  los tokens: **no cambia**.
- La vista del médico (`features/doctorLink/viewer/`) se imprime con `window.print()` y lleva clases `print:`.
- Uso de los tokens principales en clases (archivos sin pruebas):

| Token | `text-` | `bg-` | `border-` | `ring-` |
|---|---|---|---|---|
| `ink` | 490 | 62 | 44 | 10 |
| `action` | 308 | 41 | 113 | 112 |
| `confirmed` | 19 | 69 | 1 | 25 |
| `surface` | — | 232 | — | — |
| `hint` | 18 | 275 | 252 | — |
| `white` (no es token) | 116 | 5 | 1 | 1 |

- Colores de la paleta de Tailwind que **no** son tokens y no cambiarían con el tema: `text-slate-600` (94),
  `border-slate-300` (49), `bg-emerald-800` (39, el `hover:` del botón sólido), `text-red-*` (28), `bg-slate-100` (16),
  `text-slate-500` (12) y otros sueltos (`rose-*`, `slate-200/400/50`). `noColorLiterals.test.ts` solo detecta hex
  entre corchetes (`text-[#…]`), no estas clases.
- Fuera de las clases: el logo (`shared/ui/Logo.tsx`, hex en `fill`), el botón de Google (colores de marca, se
  quedan) y `labelBackground` del calendario (ya usa tokens `med-*`). La gráfica de crecimiento ya usa tokens.

## R1 — Cómo cambia el tema: redefinir los tokens, no escribir `dark:` en cada clase

**Decisión**: los tokens de Tailwind v4 son variables CSS y cada utilidad (`bg-surface`, `text-ink`…) lee
`var(--color-…)`. Un bloque en `index.css` que **redefine las variables** bajo `:root[data-theme="dark"]` cambia de
golpe todas las pantallas que ya usan tokens. El bloque va dentro de `@media screen` para que lo impreso use siempre
los valores claros (FR-009). Se agrega `color-scheme: dark` en ese bloque para que los controles nativos (fechas,
barras de desplazamiento, autocompletado) también se vean oscuros.

**Por qué**: el refactor 028 ya llevó los colores a tokens. Redefinirlos toca **un archivo** en lugar de agregar
`dark:` a ~1 800 clases, y una pantalla nueva queda oscura sin hacer nada extra.

**Alternativas**: variante `dark:` en cada clase (`@custom-variant dark`). Se descarta: duplica cada clase, es fácil
olvidar una y no la detecta ninguna prueba.

## R2 — Tokens con dos usos: separar «texto» de «banda oscura» y agregar los colores «sobre»

Redefinir un token cambia **todos** sus usos. Tres tokens se usan como texto sobre claro **y** como fondo con texto
blanco, y en oscuro esos dos usos piden valores opuestos:

- **`ink`**: es texto en 490 lugares (en oscuro pasa a ser claro, `#e6f6f8`). En 62 lugares es el **fondo** de
  encabezados, barra lateral, día elegido, tarjeta «Tratamiento activo» y modal del plan, que debe **seguir oscuro**.
  → **Token nuevo `--color-band`** (claro `#04252b`, oscuro `#0b3b44`) y los `bg-ink` pasan a `bg-band`. `border-ink`
  y `ring-ink` (el borde de campo enfocado) siguen a `ink`: en oscuro el foco se ve claro, como debe.
- **`action`**: es texto, borde y anillo en ~530 lugares (en oscuro sube a cian `#22d3ee` para leerse) y es el
  **relleno de lo elegido** con texto blanco en 41 (spec 078). El blanco sobre `#22d3ee` no llega a 4.5:1.
  → **Token nuevo `--color-on-action`** (claro `#ffffff`, oscuro `#04252b`): el texto sobre `bg-action` usa
  `text-on-action`. La mayoría pasa por `selectedFill` de `shared/ui/selection.ts`.
- **`med-1`…`med-6`**: en oscuro suben de tono para verse sobre el fondo del calendario; el número blanco encima ya no
  llega. → **Token nuevo `--color-on-med`** (claro `#ffffff`, oscuro `#04252b`).

`confirmed` **no cambia de valor** (`#047857` con texto blanco, 5.48:1): el verde «tomada» queda idéntico en los dos
temas y no hay que tocar sus 69 rellenos. Su borde contra la superficie oscura da 2.60:1, por debajo de 3:1; WCAG no lo
exige porque el texto del botón o del chip ya dice qué es, pero se anota como desviación para que el dueño la vea.

## R3 — Colores de la paleta de Tailwind: pasan a tokens

Para que nada quede fijo en claro (FR-011):

| Hoy | Pasa a | Nota |
|---|---|---|
| `text-slate-600` | `text-muted` | `muted` ya es `#475569`, el slate-600 del diseño; el `slate-600` de Tailwind v4 (oklch) es casi igual |
| `text-slate-500` | `text-placeholder` | mismo valor en claro |
| `border-slate-300` (y `200`/`400`) | **token nuevo `--color-field-border`** | claro `#cbd5e1` |
| `bg-slate-100` (y `50`/`200`) | `bg-disabled` | mismo valor en claro |
| `text-red-700`, `border-red-*`, `ring-red-*`, `bg-rose-*` | `error` y **token nuevo `--color-error-soft`** | claro `#b91c1c` / `#fff1f2` |
| `hover:bg-emerald-800` | **token nuevo `--color-confirmed-hover`** | `#065f46` en los dos temas |
| `text-white` sobre `band`/`confirmed`/`ink-soft` | se queda | el blanco es correcto en los dos temas |
| `print:*` de la vista del médico | se quedan | solo aplican al imprimir |

La protección pasa de `noColorLiterals.test.ts` (hex entre corchetes) a una prueba que además **rechaza las familias de
la paleta de Tailwind** (`slate`, `gray`, `red`, `rose`, `emerald`, `cyan`, `amber`, `bg-white`, `text-black`…) en
`frontend/src`, salvo una lista corta y razonada: `text-white`/`stroke-white`/`ring-white`/`outline-white` (van sobre
fondos que son oscuros en los dos temas), las clases `print:` y el logo de Google.

**Sombras**: la sombra `rgba(4,37,43,0.07)` de las tarjetas (70 usos) no se ve sobre fondo oscuro y no estorba. Se deja
como está: en oscuro la tarjeta se separa del fondo por su tono, no por la sombra.

## R4 — Sin destello y con la PWA: un script de arranque antes del primer cuadro

**Decisión**: `public/theme-boot.js`, un script externo y síncrono en el `<head>` de `index.html`, junto a
`boot-guard.js`. La CSP (`public/_headers`) no admite scripts en línea. El script lee la elección del dispositivo,
resuelve «Como el teléfono» con `matchMedia('(prefers-color-scheme: dark)')` y pone `data-theme="light|dark"` en
`<html>` antes de que se pinte nada. React lo mantiene después con un hook `useTheme` (`shared/theme/`): escucha el
cambio del sistema y el evento `storage`, que avisa a las otras pestañas.

- **Barra del sistema (FR-010)**: el encabezado es una banda oscura en los dos temas, así que `theme-color` `#04252b`
  ya acompaña a ambos. La pantalla de arranque de la PWA (`background_color` `#04252b`) ya es oscura. **No cambian.**
- **Logo**: los `fill` en hex de `Logo.tsx` pasan a clases con tokens (`fill-action`, `fill-confirmed`…). La variante
  «sobre fondo claro» del cuadro (`action`) se vuelve cian en oscuro, que es justo la variante «sobre fondo oscuro».

## R5 — Dónde se guarda la elección y dónde se elige

- `localStorage`, clave `peditrack.theme`, con valores `system` (o ausente), `light` o `dark`, leída con
  `try/catch` como `reminders/deviceChoice.ts`. No va a la caché sin conexión (`PERSISTED_ROOTS` es la caché de datos,
  no aplica) y no se manda al servidor.
- **El selector** va en **«Mi cuenta» (`/cuenta`)**, en una tarjeta «Apariencia» con tres opciones: «Como el
  teléfono», «Claro» y «Oscuro». Es un `radiogroup` con la regla de selección de la spec 078 (`selectedFill`, que ya
  usa `text-on-action`). Lleva diseño de teléfono y de web por separado. **No hay mock**: se arma con el sistema
  visual; si el dueño pide uno a Claude Design, manda el mock.
- La vista del hijo (`/hijo`), la pantalla de «Tomada» y la liga del médico no tienen ajustes: siguen al dispositivo,
  o a la elección guardada si en ese dispositivo hay una.

## R6 — Paleta oscura (aprobada por el dueño el 2026-12-13)

Fondos: `canvas` `#011b20`, `surface` `#0a2f37` y `hint` `#0c3a42`, ordenados de más a menos profundo. La banda
(`band`) es `#0b3b44`.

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

**Desviaciones — aprobadas el 2026-12-13 tal como están (el verde `confirmed` no cambia)**:

1. El verde `confirmed` no cambia. Su relleno se distingue de la tarjeta oscura con 2.60:1, y el texto blanco encima
   da 5.48:1. La alternativa es un verde claro `#34d399` con texto oscuro: 7.41:1 contra la superficie, pero entonces
   «tomada» se ve distinta en cada tema y hay que tocar 69 rellenos.
2. La banda oscura (`band` `#0b3b44`) contra el fondo (`canvas` `#011b20`) da 1.46:1: el encabezado se distingue del
   contenido por su tono y por su borde inferior recto. No es texto ni control, así que no hay mínimo que cumplir.
3. La paleta es propuesta propia, porque no hay mock. Si se pide uno a Claude Design, manda el mock, salvo los mínimos
   de contraste.

## R7 — Pruebas

- **Unidad**: `useTheme` (elección, sistema, evento `storage`), el selector «Apariencia» en sus dos diseños, y
  **`darkPalette.test.ts`**. Esta última lee el bloque oscuro de `index.css` y comprueba cada pareja de la tabla R6
  con la fórmula de WCAG, para que un cambio de color que rompa el contraste falle en CI.
- **E2E**: `e2e/modo-oscuro.spec.ts` emula `colorScheme: 'dark'` y recorre los flujos críticos con `e2e/a11y.ts`
  (axe), a 390 px y a 1280 px: inicio, detalle del hijo, nueva consulta, marcar una toma, calendario, crecimiento,
  «Mi cuenta», acceso y la vista del médico. También cubre la elección «Oscuro» con el sistema en claro, que se
  conserve al recargar, y que al imprimir la vista del médico salga en claro.
- Se corre con `scripts/e2e-local.sh` antes de subir. Los tres navegadores (`chromium`, `firefox`, `webkit`) entran
  en `CROSS_BROWSER_SPECS` porque el comportamiento del tema del sistema cambia entre motores.
