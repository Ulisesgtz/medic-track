---
description: "Lista de tareas de la spec 107 — Modo oscuro"
---

# Tareas: Modo oscuro

**Entrada**: Documentos de diseño desde `specs/107-modo-oscuro/`

**Prerrequisitos**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R7; la paleta de R6 está
aprobada), [data-model.md](data-model.md), [contracts/ui-theme.md](contracts/ui-theme.md), [quickstart.md](quickstart.md)

**Pruebas**: obligatorias por el Principio VI (>90 % de cobertura) y por la regla de ub-mode: se escribe primero la
prueba que falla y después el código. Los E2E se corren con `scripts/e2e-local.sh` antes de subir, nunca por primera
vez en CI.

**Organización**: por historia de usuario. Antes de las historias hay una fase base que **no cambia nada en claro**:
los E2E existentes son su red de seguridad.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- **[US1]/[US2]/[US3]**: historia de usuario de spec.md.
- Las rutas son relativas a la raíz del repositorio. Todo el código vive en `frontend/`.

---

## Fase 1: Configuración

**Propósito**: dejar listas las herramientas de medición antes de tocar colores.

- [X] T001 Crear `frontend/src/shared/theme/contrast.ts` con `contrastRatio(fg: string, bg: string): number` (fórmula de luminancia relativa de WCAG 2.x, hex de 6 dígitos) y su prueba `frontend/src/shared/theme/contrast.test.ts` con casos conocidos: blanco/negro = 21, `#ffffff`/`#047857` ≈ 5.48, `#e6f6f8`/`#0a2f37` ≈ 12.82
- [X] T002 [P] Agregar a `frontend/src/shared/theme/` un lector de prueba `readCssTokens.ts` que, dado el texto de `index.css`, devuelva los `--color-*` del bloque `@theme` y los del bloque `:root[data-theme="dark"]` como dos mapas `token → hex`, con su prueba `readCssTokens.test.ts`. Solo lo usan las pruebas, no se importa en la app

---

## Fase 2: Base (bloqueante) — tokens nuevos y migración de clases, sin cambio visual en claro

**Propósito**: que **todo** color de la app pase por un token que se pueda redefinir (research R2 y R3). Al terminar,
en claro la app se ve igual. Ninguna historia puede empezar antes.

**⚠️ CRÍTICO**: cada token nuevo lleva **el mismo valor claro que el color al que reemplaza**.

- [X] T003 Agregar al bloque `@theme` de `frontend/src/index.css` los tokens nuevos con su valor claro: `--color-band: #04252b`, `--color-on-action: #ffffff`, `--color-on-med: #ffffff`, `--color-field-border: #cbd5e1`, `--color-error-soft: #fff1f2`, `--color-confirmed-hover: #065f46` (data-model.md, «Tokens nuevos»)
- [X] T004 Ampliar `frontend/src/shared/ui/noColorLiterals.test.ts` (primero la prueba, en rojo) para que además de `-[#hex]` rechace en `frontend/src/**/*.{ts,tsx}` (sin `.test.` ni `test-utils`) las clases de la paleta de Tailwind: familias `slate|gray|zinc|neutral|stone|red|rose|emerald|green|cyan|sky|teal|amber|yellow|orange|blue|indigo|violet|purple|pink`, y `bg-white`, `bg-black`, `text-black`, `border-white`, con cualquier prefijo de variante (`hover:`, `focus:`, `disabled:`…). Permitidas, con un comentario que diga por qué: `text-white`, `stroke-white`, `ring-white`, `outline-white` (van sobre `band`, `confirmed` o `ink-soft`, oscuros en los dos temas), toda clase con prefijo `print:`, y `features/account-signup/GoogleSignupButton.tsx` (colores de marca). La prueba debe listar el archivo y la clase de cada infracción
- [X] T005 Cambiar `bg-ink` por `bg-band` en todo `frontend/src` (62 usos: encabezados `AppHeader`, barra lateral, día elegido del calendario, tarjeta «Tratamiento activo», franja del modal del plan…; localizarlos con `grep -rn "bg-ink\b" frontend/src --include=*.tsx --include=*.ts`). `text-ink`, `border-ink` y `ring-ink` **no** cambian (research R2). Lo mismo con `from-ink`/`to-ink` si aparecen. Actualizar las pruebas que fijan clases y esperan `bg-ink`
- [X] T006 Cambiar a `text-on-action` el texto blanco que va sobre `bg-action`: en `frontend/src/shared/ui/selection.ts` (`selectedFill` pasa a `'border-action bg-action text-on-action'`) y en cada `text-white` que comparte elemento o hereda de un `bg-action` en `frontend/src` (revisar uno por uno los `text-white` cerca de `bg-action`). Actualizar `selection.test.ts` y `noInkSelection.test.ts`
- [X] T007 Cambiar a `text-on-med` el número y la etiqueta blancos que van sobre `bg-med-*`: `frontend/src/features/consultations/CalendarDayLabels.tsx`, la leyenda y la lista de tomas del calendario (`grep -rn "bg-med-" frontend/src`), y `labelBackground` en `frontend/src/features/consultations/treatmentDays.ts` si fija el color del texto. Actualizar sus pruebas
- [X] T008 [P] Migrar las clases de gris pizarra a tokens en `frontend/src` (research R3): `text-slate-600` → `text-muted`, `text-slate-500` → `text-placeholder` (incluido `placeholder:text-slate-500` → `placeholder:text-placeholder`), `text-slate-700` → `text-calendar-text`, `border-slate-300`/`border-slate-200`/`border-slate-400`/`border-slate-500` → `border-field-border`, `bg-slate-100`/`bg-slate-50`/`bg-slate-200` → `bg-disabled`, `bg-slate-300`/`bg-slate-400` → `bg-disabled-edge`. Empezar por `frontend/src/shared/ui/formStyles.ts` y actualizar `formStyles.test.ts`
- [X] T009 [P] Migrar rojos y verdes a tokens en `frontend/src`: `text-red-700`/`text-red-600` → `text-error`, `border-red-*` → `border-error`, `ring-red-*` → `ring-error`, `bg-red-*`/`bg-rose-*` → `bg-error-soft`, `hover:bg-rose-50` → `hover:bg-error-soft`, `text-rose-*` → `text-error`, `border-rose-*` → `border-error`, `hover:bg-emerald-800` → `hover:bg-confirmed-hover`, y cualquier otro `emerald-*` a `confirmed`/`confirmed-hover` según su papel. Archivos con más usos: `features/account/DeleteAccountPage.tsx`, `shared/ui/formStyles.ts`, `features/appointments/AppointmentFields.tsx`, `features/account-signup/SignupWeb.tsx`, `features/account-signup/SignupPhone.tsx`
- [X] T010 [P] Migrar los colores que quedan de la paleta de Tailwind hasta que T004 pase en verde (`bg-white` → `bg-surface`, `cyan-*`/`amber-*`/otros → su token por papel, según `design-tokens.md`); en caso de duda sobre el papel de un color, conservar el valor claro exacto con el token de igual valor
- [X] T011 Pasar a tokens los colores fuera de clases de `frontend/src/shared/ui/Logo.tsx`: el `fill` del cuadro (`#22d3ee`/`#0e7490`) y los de la cápsula (`#ffffff`, `#047857`) a clases `fill-bright`/`fill-action`/`fill-white`/`fill-confirmed`, conservando las dos variantes actuales (`dark` y la clara). Revisar su prueba. **No** se tocan `features/pdfExport/**` ni `features/doctorLink/viewer/printSheet.ts` (son de papel) ni `GoogleSignupButton.tsx`
- [X] T012 Verificar la fase base: `cd frontend && npx vitest run --coverage` en verde, `scripts/e2e-local.sh` completo en verde, y una comparación de capturas en claro de inicio, detalle del hijo, calendario y «Mi cuenta» a 390 y 1280 px antes y después de la fase (sin diferencias visibles). Commit y push de la rama

**Punto de control**: todos los colores pasan por tokens; en claro nada cambió.

---

## Fase 3: Historia de Usuario 1 — La app sigue el tema oscuro del teléfono (Prioridad: P1) 🎯 MVP

**Objetivo**: con el dispositivo en oscuro, todas las pantallas se ven oscuras desde el primer cuadro y cambian en
vivo con el sistema (FR-001 a FR-004, FR-007, FR-008, FR-010).

**Prueba independiente**: emular `prefers-color-scheme: dark` y recorrer inicio, detalle del hijo, nueva consulta,
marcar una toma, calendario y crecimiento a 390 y 1280 px. Axe sin infracciones y sin destello blanco al recargar.

### Pruebas de la Historia de Usuario 1 (primero, en rojo)

- [X] T013 [P] [US1] Crear `frontend/src/shared/theme/darkPalette.test.ts`: con `readCssTokens` (T002) y `contrastRatio` (T001) sobre `index.css`, comprueba (a) que **cada** `--color-*` de `@theme` tiene valor en el bloque oscuro, salvo `print-muted` y `print-rule`, que deben quedar fuera, y (b) cada pareja de la tabla R6 de `research.md`: ≥ 4.5 en texto (p. ej. `ink`/`surface`, `muted`/`surface`, `muted`/`hint`, `action`/`surface`, `on-action`/`action`, blanco/`band`, `bright`/`band`, `ink-muted`/`band`, `confirmed-strong`/`confirmed-soft`, `pending-strong`/`pending-soft`, `on-pending-chip`/`pending-soft`, `on-pending`/`pending`, `on-pending-muted`/`pending`, `calendar-*`/`surface`, `placeholder`/`surface`, `error`/`surface`, `error`/`error-soft`, `on-med`/cada `med-*`) y ≥ 3 en controles y gráficas (`field-border`, `field-edge`, `hint-border`, `curve`, `pending-dot` contra `surface`, cada `med-*` contra `hint` y contra `band`, `ink-edge`/`band`). Blanco/`confirmed` se comprueba ≥ 4.5; el borde de `confirmed` contra `surface` (2.60) queda documentado como desviación aprobada y **no** se comprueba
- [X] T014 [P] [US1] Crear `frontend/src/shared/theme/themePreference.test.ts` según data-model.md: la clave `peditrack.theme` acepta solo `light` | `dark`; ausente, vacío o cualquier otro valor = `system`; `system` se guarda **quitando la clave**; si `localStorage` lanza (modo privado), leer devuelve `system` y escribir no lanza; `resolveTheme(preference, prefersDark)` devuelve `light` | `dark`
- [X] T015 [P] [US1] Crear `frontend/src/shared/theme/useTheme.test.tsx` según contracts/ui-theme.md §4: con preferencia `system`, un `change` de `matchMedia('(prefers-color-scheme: dark)')` actualiza `resolved` y `document.documentElement.dataset.theme` sin volver a montar; con `light`/`dark`, ignora el sistema; quita los listeners al desmontar
- [X] T016 [P] [US1] Crear `frontend/e2e/modo-oscuro.spec.ts` (contexto con `colorScheme: 'dark'`, los dos diseños de `e2e/helpers.ts` 390 y 1280 px): (1) axe con `e2e/a11y.ts`, sin infracciones de contraste en inicio, detalle del hijo, nueva consulta, marcar una toma, calendario con el día elegido y etiquetas «Inicio»/«Fin», crecimiento y «Lo demás»; (2) al cargar, `html[data-theme="dark"]` ya está presente en el primer `domcontentloaded` y el color de fondo calculado de `body` es `#011b20`; (3) cambiar `page.emulateMedia({ colorScheme: 'light' })` con la app abierta pasa a claro sin recargar y lo escrito en un campo sigue ahí

### Implementación de la Historia de Usuario 1

- [X] T017 [US1] Agregar a `frontend/src/index.css`, después de `@theme`, el bloque `@media screen { :root[data-theme="dark"] { … color-scheme: dark; } }` con **todos** los valores oscuros de la tabla R6 de `research.md` (aprobada), incluidos los tokens nuevos; `print-muted` y `print-rule` no van. Agregar también el token `--color-on-error` (claro `#ffffff`, oscuro `#450a0a`) y cambiar a `text-on-error` los `text-white` sobre `bg-error` (`DocumentFormFields`, `FileAttachments`, `LinkFields`, `GrowthFormPage`, `IllnessLogForm`, botón de peligro de `ConfirmDialog`), con una guarda en `noColorLiterals.test.ts` como la de `bg-action`; `error-on-band` queda `#fecaca` en los dos temas; `border-placeholder` (radios sin marcar) usa el `placeholder` oscuro. Revisar sobre qué fondo va el `text-white` de `ErrorScreen.tsx:35` (`tone === 'dark'`). Añadir estas parejas a T013. T013 debe pasar
- [X] T018 [US1] Crear `frontend/src/shared/theme/themePreference.ts` (`readPreference`, `writePreference`, `resolveTheme`, constante `THEME_STORAGE_KEY = 'peditrack.theme'`), con `try/catch` como `features/reminders/deviceChoice.ts`. T014 debe pasar
- [X] T019 [US1] Crear `frontend/public/theme-boot.js`: script sin dependencias que lee `peditrack.theme`, resuelve contra `matchMedia('(prefers-color-scheme: dark)')`, pone `document.documentElement.dataset.theme` y, ante cualquier error, `light` (contracts §3). Cargarlo síncrono en el `<head>` de `frontend/index.html`, **antes** de `/boot-guard.js` y de la hoja de estilos. Comprobar que la CSP de `frontend/public/_headers` lo permite (`script-src 'self'`) y que el service worker lo precachea (si no, agregarlo a `globPatterns` en `frontend/vite.config.ts`)
- [X] T020 [US1] Crear `frontend/src/shared/theme/useTheme.ts` (contracts §4) y un `ThemeSync` montado una sola vez en `frontend/src/main.tsx`, fuera de las rutas, para que el seguimiento del sistema funcione también en `/hijo`, `/toma` y `/medico`. T015 debe pasar
- [X] T021 [US1] Revisar a mano en oscuro (390 y 1280 px) las pantallas de los flujos críticos y corregir lo que se vea mal: el encabezado `band` contra `canvas`, los esqueletos (`skel`), la gráfica de crecimiento (`curve`, `grid`, puntos `action`), el calendario (puntos, aro del día elegido, etiquetas), los modales y los chips de toma. Todo arreglo va por tokens, nunca con `dark:` ni con hex
- [X] T022 [US1] Agregar a `specs/005-identidad-visual-front-end/design-tokens.md` la sección «Modo oscuro (spec 107)»: el mecanismo (`data-theme`, bloque en `index.css`, `@media screen`), la tabla de R6 con contrastes, los tokens nuevos en sus tablas, las dos desviaciones aprobadas y la regla «nunca `dark:` ni colores de la paleta de Tailwind: siempre tokens» (FR-001)
- [X] T023 [US1] Correr `scripts/e2e-local.sh e2e/modo-oscuro.spec.ts` hasta verde; `crapper` y `dryer` de ub-mode sobre la fase; commit y push

**Punto de control**: la P1 funciona sola. Con el sistema en oscuro, la app entera se ve oscura.

---

## Fase 4: Historia de Usuario 2 — Elegir el tema dentro de la app (Prioridad: P2)

**Objetivo**: «Como el teléfono» / «Claro» / «Oscuro» en «Mi cuenta», aplicado al instante y conservado en el
dispositivo (FR-005, FR-006).

**Prueba independiente**: con el sistema en claro, elegir «Oscuro», recargar y que siga oscuro; elegir «Como el
teléfono» y que vuelva a claro.

### Pruebas de la Historia de Usuario 2 (primero, en rojo)

- [X] T024 [P] [US2] Ampliar `frontend/src/shared/theme/useTheme.test.tsx`: `setPreference('dark')` guarda la clave y pone `data-theme="dark"` al instante; `setPreference('system')` quita la clave y vuelve al sistema; un evento `storage` de otra pestaña con la clave `peditrack.theme` actualiza `preference` y `resolved`
- [X] T025 [P] [US2] Crear `frontend/src/features/account/AppearanceCard.test.tsx` (contracts §5): título «Apariencia»; `radiogroup` con nombre accesible «Tema» y tres `radio` en orden «Como el teléfono» · «Claro» · «Oscuro» (en la web, «Como el dispositivo»), cada uno con `aria-checked` correcto; el elegido lleva las clases de `selectedFill` y una segunda señal visible (✓ o punto); las flechas mueven la selección dentro del grupo; elegir no navega. Probar el diseño de teléfono y el de web por separado (mock de `useIsDesktop`)
- [X] T026 [P] [US2] Ampliar `frontend/e2e/modo-oscuro.spec.ts`: con `colorScheme: 'light'`, ir a `/cuenta`, elegir «Oscuro» → `html[data-theme="dark"]`; recargar → sigue oscuro desde el primer cuadro; elegir «Como el teléfono» → claro; con dos páginas del mismo contexto, cambiar en una y que la otra lo tome. En 390 y 1280 px

### Implementación de la Historia de Usuario 2

- [X] T027 [US2] Agregar `setPreference` y la escucha del evento `storage` a `frontend/src/shared/theme/useTheme.ts`. T024 debe pasar
- [X] T028 [US2] Crear `frontend/src/features/account/AppearanceCard.tsx` con su diseño de teléfono y de web (`useIsDesktop`, `shared/ui/`), con la tarjeta, la tipografía y `selectedFill` del sistema visual, controles de ≥ 44 px y foco visible, y ponerla en `frontend/src/features/account/AccountPage.tsx` antes de las acciones de descarga y eliminación de la cuenta. T025 debe pasar
- [X] T029 [US2] Correr `scripts/e2e-local.sh e2e/modo-oscuro.spec.ts`, `crapper` y `dryer`; commit y push

**Punto de control**: la P1 y la P2 funcionan juntas y cada una por su lado.

---

## Fase 5: Historia de Usuario 3 — Las piezas fuera de la pantalla principal (Prioridad: P3)

**Objetivo**: acceso, registro, vista del hijo, «Tomada», primer uso y la liga del pediatra en pantalla, todos en
oscuro; lo impreso en claro (FR-008, FR-009).

**Prueba independiente**: con el sistema en oscuro, abrir cada pantalla; imprimir la vista del médico y que salga en
claro.

### Pruebas de la Historia de Usuario 3 (primero, en rojo)

- [X] T030 [P] [US3] Ampliar `frontend/e2e/modo-oscuro.spec.ts` con axe en oscuro en: inicio de sesión y registro (`features/auth/LoginPage.tsx`, `features/account-signup/*`), la vista del hijo (`/hijo`), la pantalla de «Tomada» (`/toma`, spec 085), el primer uso guiado (spec 071) y la vista del médico (`/medico`), a 390 y 1280 px
- [X] T031 [P] [US3] Ampliar `frontend/e2e/modo-oscuro.spec.ts`: en la vista del médico, con `page.emulateMedia({ media: 'print', colorScheme: 'dark' })`, el fondo calculado de `body` es blanco y el texto es oscuro; el PDF del historial (spec 050) se genera igual que en claro (sus colores no dependen del tema)

### Implementación de la Historia de Usuario 3

- [X] T032 [US3] Corregir en oscuro lo que T030 encuentre en esas pantallas, siempre con tokens; revisar en particular el logo sobre `canvas` en acceso y registro y los `print:` de `features/doctorLink/viewer/`
- [X] T033 [US3] Correr `scripts/e2e-local.sh e2e/modo-oscuro.spec.ts`, `crapper` y `dryer`; commit y push

**Punto de control**: las tres historias funcionan.

---

## Fase 6: Pulido y aspectos transversales

- [X] T034 Agregar `e2e/modo-oscuro.spec.ts` a `CROSS_BROWSER_SPECS` en `frontend/playwright.config.ts` y correrlo con `E2E_PROJECT=webkit` y `E2E_PROJECT=firefox` vía `scripts/e2e-local.sh`
- [X] T035 [P] Agregar la entrada de la spec 107 a `FEATURES.md` (qué hace, dónde vive, pendientes del dueño: probar la PWA instalada en iPhone y Android en DEV, SC-002, y la prueba con padres de noche, SC-005)
- [X] T036 [P] Actualizar `frontend/CLAUDE.md`: `shared/theme/` (preferencia, `useTheme`, `theme-boot.js`), la regla «todo color por token; nada de `dark:` ni de la paleta de Tailwind» y la prueba que la vigila
- [X] T037 [P] Quitar del `BACKLOG.md` la entrada «Modo oscuro de la app» (marcarla hecha en la spec 107) y anotar lo que se dejó fuera: sincronizar la elección con la cuenta, tema oscuro del sitio público (`site/`) y del PDF
- [X] T038 Correr `mutator` de ub-mode sobre los archivos nuevos de la spec (`frontend/src/shared/theme/**`, `frontend/src/features/account/AppearanceCard.tsx`, `frontend/public/theme-boot.js`) y cerrar los mutantes que sobrevivan con pruebas
- [X] T039 Verificación final: `cd frontend && npx vitest run --coverage` (> 90 %), `scripts/e2e-local.sh` completo, y el recorrido a mano de [quickstart.md](quickstart.md) en el Browser pane a 390 y 1280 px con capturas en claro y oscuro; abrir el PR de `feature/107-modo-oscuro` a `develop`

---

## Dependencias y orden de ejecución

- **Fase 1** (T001–T002): sin dependencias.
- **Fase 2** (T003–T012): depende de la Fase 1 solo para T004. **Bloquea todas las historias.** T003 va primero. T005,
  T006 y T007 tocan a veces los mismos componentes: van en orden. T008, T009 y T010 pueden ir en paralelo entre sí si
  se reparten por archivos. T012 cierra la fase.
- **US1** (Fase 3): depende de la Fase 2. Es el MVP.
- **US2** (Fase 4): depende de US1 (`useTheme`, el bloque oscuro).
- **US3** (Fase 5): depende de US1; es independiente de US2.
- **Pulido** (Fase 6): al final.

### Dentro de cada historia

Pruebas en rojo → implementación → pruebas en verde → `crapper`/`dryer` → commit y push.

### Oportunidades en paralelo

- T001 y T002.
- T008, T009 y T010 (repartidos por archivos distintos).
- En US1: T013, T014, T015 y T016 (pruebas, archivos distintos).
- En US2: T024, T025 y T026.
- US2 y US3 pueden avanzar en paralelo una vez cerrada US1.
- T035, T036 y T037.

## Ejemplo de ejecución en paralelo (US1)

```text
Pruebas a la vez:
  T013 darkPalette.test.ts
  T014 themePreference.test.ts
  T015 useTheme.test.tsx
  T016 e2e/modo-oscuro.spec.ts
Después, en orden: T017 (bloque CSS) → T018 → T019 → T020 → T021 → T022 → T023
```

## Estrategia de implementación

1. **MVP**: Fase 1 + Fase 2 + US1. Con eso, quien tiene el teléfono en oscuro ya tiene la app en oscuro. Se puede
   abrir el PR aquí si conviene revisar por partes.
2. **Incremento 2**: US2 (el selector en «Mi cuenta»).
3. **Incremento 3**: US3 (las pantallas de entrada y la impresión).
4. **Cierre**: Fase 6.

La Fase 2 es la más grande (unas 350 clases cambiadas) y la de más riesgo de romper algo en claro. Por
eso va sola, con la prueba ampliada de T004 como guía y la suite E2E completa como red antes de pasar al oscuro.
