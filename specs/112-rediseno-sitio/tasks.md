---
description: "Tareas de la spec 112: rediseño del sitio público y logo único"
---

# Tareas: Rediseño del sitio público y logo único

**Entrada**: `specs/112-rediseno-sitio/` — spec.md, plan.md, research.md (R1–R17), data-model.md, contracts/logo.md, contracts/sitio.md, quickstart.md y el mock de `referencia/`.

**Pruebas**: obligatorias (constitución, Principio VI): 90 % o más en `site/` y `frontend/`, y E2E de cada página. Cada tarea de código escribe **primero** su prueba (TDD, ub-mode). `crapper` y `dryer` al cerrar cada fase; `mutator` una vez, al final, sobre los archivos nuevos.

**Organización**: por historia de usuario (US1–US5 de spec.md). Commits pequeños y push de la rama en cada fase; **un solo PR al final** (R2).

**Reglas para todas las páginas**

- El mock manda: abrir `referencia/<Página>.png` (1440) y `<Página>Tel.png` (390) junto a la página construida y comparar sección por sección antes de cerrar la tarea. Los valores exactos (tamaños, espacios, trazos) están en el `.dc.html` del mismo nombre.
- Lo que quede distinto se anota al momento en `referencia/desviaciones.md`, con su motivo.
- Colores solo por token (`noColorLiterals.test.ts`); títulos en Bagel Fat One 400; sobre cian y celeste, enlaces y textos en tinta (R12).
- Títulos, descripciones, direcciones, anclas y textos legales no se tocan, salvo lo que aquí se dice.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- Las rutas son relativas a la raíz del repositorio.

---

## Fase 1: Configuración

- [X] T001 Actualizar la rama con `origin/develop` y correr `npm ci` en `site/` y en `frontend/`. Confirmar que las unitarias del sitio pasan antes de cambiar nada.
- [X] T002 Tomar la copia de control del sitio de hoy en `site/src/__fixtures__/seo-antes.json`, con `site/src/seoFreeze.test.ts` que la compara con el HTML armado: por página, dirección, `title`, descripción, `canonical`, `robots`, tipos y contenido de los datos estructurados, `og:image` y lista de anclas (`id`); además `sitemap.xml`, `robots.txt` y `_redirects`. La única diferencia admitida es el `h1` de `/`, escrita como excepción en la prueba (FR-023, SC-007).
- [X] T003 [P] Agregar la letra de títulos: `site/public/fonts/bagel-fat-one.woff2` (el archivo latino de `@fontsource/bagel-fat-one`, sin modificar, ~24 KB) y `site/public/fonts/OFL-BagelFatOne.txt` con su licencia. No se agrega el paquete a `site/package.json`.
- [X] T004 [P] Crear `specs/112-rediseno-sitio/referencia/desviaciones.md` con las ya decididas: aviso médico, Preguntas y contactos en el pie (R15); «Saltar al contenido»; botón «Abrir todas» (R10); color del foco (R12); «Un expediente médico familiar» en la portada (R16); nombre en texto en el correo (R4).

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T005 Tokens en `site/src/theme.css`: `--font-display` («Bagel Fat One» con una letra de respaldo ajustada con `size-adjust` y `ascent-override`), `@font-face` con `font-display: swap`, `--breakpoint-tab: 51.3125rem` (821 px), `--breakpoint-web: 72.5625rem` (1161 px) y los colores propios del sitio de data-model.md. Agregar esos nombres a `SITE_ONLY` en `site/src/sync.test.ts` (R3, R8).
- [X] T006 Agregar `--color-brand-tile` (`#04252b`; en oscuro `#22d3ee`) y `--color-brand-half` (`#22d3ee`; en oscuro `#047857`) a los bloques claro y oscuro de `frontend/src/index.css`, y su valor claro a `site/src/theme.css` (R6).
- [X] T007 Definición del logo en `frontend/src/shared/ui/logoShape.ts`, copia exacta en `site/src/ui/logoShape.ts`, según data-model.md: placa 64×64 con esquina de 18, giro de −20°, dos mitades, ojos, sonrisa, variante `small` y `wordmark`. Solo datos, sin colores.
  - Los trazos de la cápsula son los de `referencia/AppMarca.dc.html`.
  - `wordmark`: contorno de «PediTrack» sacado una sola vez de la letra, con una herramienta fuera del repositorio; el comentario dice cómo se hizo.
  - Prueba en `site/src/sync.test.ts`: los dos archivos son iguales byte a byte.
- [X] T008 Logo del sitio en `site/src/ui/Logo.tsx` (`LogoMark` y `Logo` con el nombre como trazo, `currentColor`), con las versiones de fondo claro y oscuro. El enlace se anuncia «PediTrack» una sola vez. Actualizar `site/src/ui/ui.test.tsx`.
- [X] T009 [P] Personajes en `site/src/ui/characters.ts` y `site/src/ui/Peg.tsx`, con prueba en `site/src/ui/Peg.test.tsx`: `abuela`, `papa`, `mama`, `sofia`, `mateo`, `leo`; ojos abiertos o cerrados; siempre `aria-hidden` y con `data-figure` (lo usa T016); sin `id` repetidos. Trazos de `referencia/AppMarca.dc.html` y `Privacidad.dc.html` (R13).
- [X] T010 [P] Piezas base en `site/src/ui/`: `Button.tsx` (relleno en tinta o cian según el fondo, con borde y enlace; 44 px o más), `Accordion.tsx` (`<details>` con la flecha del mock), `Heading.tsx` (H2 y H3) y `Tag.tsx` («Plan gratis» con borde, «Plan completo» relleno). Pruebas en `site/src/ui/ui.test.tsx`.
- [X] T011 Base de `site/src/styles.css`: letra de títulos con peso 400 y `font-synthesis: none`; foco de 4 px en tinta sobre fondos claros y en cian sobre tinta, con una clase de tono en la sección; `scroll-behavior` quieto con «reducir movimiento»; reglas del menú al nuevo corte. Quitar el «+» y el «–» de los acordeones.
- [X] T012 Encabezado en `site/src/layout/Header.tsx` y `MobileMenu.tsx`: tonos cian, tinta y claro; menú completo desde 1161; «Menú» desde ahí hacia abajo; «Iniciar sesión» en la barra desde 821 y dentro del panel siempre; página actual subrayada; «Familia» nunca marcada. «Saltar al contenido» se conserva en `Layout.tsx`. Pruebas en `site/src/layout/layout.test.tsx`.
- [X] T013 Simplificar `site/src/menu.ts` (R9): abrir, cerrar, Escape con regreso del foco al botón, texto «Menú» / «Cerrar» y `aria-expanded`. Se quitan el diálogo y el encierro del foco. Sin script, `#menu` lo abre con `:target`. Reescribir `site/src/menu.test.ts` con ese comportamiento.
- [X] T014 Pie en `site/src/layout/Footer.tsx`: enlaces del mock más Preguntas; «Blog» solo si hay guías; contactos solo si están configurados; `FOOTER_NOTICE` sin cambios (FR-012, FR-013).
- [X] T015 `site/src/ui/PageHead.tsx`: encabezado de las interiores (H1 de `pages.ts`, apoyo, anclas y figuras) y el cierre en cian con «Crear cuenta gratis». Las migas dejan de dibujarse; siguen en `site/src/seo.tsx`. Precargar la letra de títulos en `seo.tsx` (única línea nueva del `<head>`).
- [X] T016 Ayudas de E2E en `site/e2e/helpers.ts`: `checkWidths(page, path)` recorre 390, 600, 768, 900, 1100, 1160, 1161 y 1440 px y exige cero desborde horizontal, un solo menú visible y **ninguna figura marcada `data-figure` cortada por su caja ni fuera de la pantalla**; `expectOnlyOwnRequests` y cero cookies (SC-002, SC-008).

**Punto de control**: la portada actual sigue armando con encabezado, pie y logo nuevos. `crapper`, `dryer`, commit y push.

---

## Fase 3: Historia de Usuario 1 - La portada nueva (Prioridad: P1) 🎯 MVP

**Objetivo**: la portada del mock, con ficha por hijo y sin depender de scripts.

**Prueba Independiente**: abrir `/` a 390, 900 y 1440 px junto a `AppTelefono.png`, `AppWeb-900.png` y `AppWeb.png`; crear una cuenta desde ella; repetir con scripts bloqueados.

- [X] T017 [US1] Escribir primero `site/e2e/inicio.spec.ts`: H1 nuevo y único, secciones del mock en orden, «Crear cuenta gratis» hacia `/signup` de la app, preguntas, menú por ancho, `axe` con el menú cerrado y abierto, `checkWidths`, y un bloque sin JavaScript (se lee todo, Mateo elegido, se puede cambiar de hijo, el menú abre).
- [X] T018 [P] [US1] Datos de ejemplo en `site/content/sampleChildren.ts` (`id`, `name`, `age`, `lastVaccine`, `lastMeasure`, `allergies`, `lastVisit`; Mateo primero), con los textos del mock. Incluir el archivo en `site/src/wording.test.ts`: sin percentiles ni valoraciones (FR-014, FR-015).
- [X] T019 [P] [US1] Dibujos de la portada en `site/src/ui/art/`: teléfono con «Hoy, Mateo», receta a mano con su lectura, cápsulas de horario y aviso de las 14:00. Estados «Tomada» y «Sin marcar». Cada uno con `role="img"` y descripción, o `aria-hidden` si el texto de al lado ya lo dice.
- [X] T020 [US1] Selector de hijos en `site/src/ui/ChildPicker.tsx`, con prueba propia: `fieldset` con tres `radio` y CSS que muestra la ficha del elegido; flechas del teclado; el elegido se distingue por algo más que el color (R9).
- [X] T021 [US1] Portada en `site/src/pages/Home.tsx`: las secciones de `AppWeb`, con planes y preguntas desde `content/plans.ts` y `content/faq.ts`, y «Un expediente médico familiar» en el párrafo de la familia (R16). Conservar `/#familia`. Reescribir `Home.test.tsx`.
- [X] T022 [US1] Cambiar el `h1` de `/` en `site/src/pages.ts` por «Lo que dijo el pediatra, siempre a la mano», y agregar a `site/src/pages.test.ts` una prueba que busca las seis frases de la spec 080 en el texto visible del sitio (FR-008, FR-009).
- [X] T023 [US1] Medir la portada con Lighthouse móvil: contenido principal en menos de 2.5 s y CLS 0. Si la letra nueva mueve el título, corregir el respaldo en `site/src/theme.css`. Anotar el resultado en `specs/112-rediseno-sitio/quickstart.md` (SC-003).

**Punto de control**: portada completa y comparada con el mock. `crapper`, `dryer`, commit y push.

---

## Fase 4: Historia de Usuario 2 - Funciones, Planes y Preguntas (Prioridad: P1)

**Objetivo**: las tres páginas que siguen a la portada, con el mismo aspecto.

**Prueba Independiente**: ir del menú a las tres, compararlas con su mock y comprobar anclas y precios.

- [X] T024 [US2] Ajustar primero `site/e2e/funciones-planes-faq.spec.ts`: cuatro grupos, etiqueta de plan por función, anclas de siempre, 17 filas en la tabla, 15 preguntas en 5 temas, datos `FAQPage`, `axe` y `checkWidths`. En Planes, **las caras se ven completas** detrás de cada tarjeta en los ocho anchos.
- [X] T025 [P] [US2] `site/src/pages/Features.tsx`: grupos con su color y dibujo, filas desde `content/features.ts` con los `id` actuales, cierre hacia Planes.
- [X] T026 [P] [US2] `site/src/pages/Plans.tsx` y `site/src/ui/PlanTable.tsx`: Mateo asoma detrás de «Gratis» y cinco personajes detrás de «Plan completo»; tabla real (`<table>` con encabezados de fila y columna) que cabe en 390 px sin desplazarse; las tres preguntas del cobro.
- [X] T027 [P] [US2] `site/src/pages/Faq.tsx`: preguntas por tema desde `content/faq.ts`, la primera abierta, globos de adorno y cierre con «Crear cuenta gratis».
- [X] T028 [US2] Actualizar los casos de estas páginas en `site/src/pages/interior.test.tsx`.

**Punto de control**: `sync.test.ts` confirma precios y límites. `crapper`, `dryer`, commit y push.

---

## Fase 5: Historia de Usuario 3 - Un solo logo en la app y en el sitio (Prioridad: P1)

**Objetivo**: la cápsula con cara en todos los lugares de contracts/logo.md.

**Prueba Independiente**: recorrer la app en claro y en oscuro, instalarla y comprobar iconos, avisos, correo y PDF.

- [X] T029 [US3] Actualizar la rama con `origin/develop` antes de tocar la app (choques con la spec 110, R17).
- [X] T030 [US3] Generador de iconos en `site/scripts/brand.ts` y comando `brand` en `site/package.json`: escribe `favicon.svg` (variante `small`), `icon-192.png`, `icon-512.png` y `apple-touch-icon.png` (180, sin transparencia) en `site/public/` y `frontend/public/`, e `icon-maskable-512.png` en `frontend/public/`; guarda las huellas en `site/brand.lock.json`. Correrlo dos veces no cambia nada. Borrar `frontend/public/icon-maskable.svg` (R7).
- [X] T031 [US3] Prueba `site/src/brand.test.ts`: la huella coincide con `logoShape.ts` y con cada icono; medidas correctas; esquinas opacas en `apple-touch-icon.png` y en el maskable; la cápsula del maskable cabe en el 80 % central; los archivos comunes son iguales en los dos proyectos (FR-017, FR-018).
- [X] T032 [P] [US3] `frontend/src/shared/ui/Logo.tsx` con el dibujo nuevo y las mismas propiedades (`size`, `variant`, `className`); cara con `fill-on-bright`; colores por token. Actualizar `Logo.test.tsx`.
- [X] T033 [P] [US3] `frontend/src/shared/ui/Wordmark.tsx` con prueba: trazo del nombre, `currentColor`, `aria-hidden`.
- [X] T034 [US3] Poner `Wordmark` en los siete lugares que hoy escriben `Pedi<span>Track</span>`: `features/account-signup/SignupPhone.tsx`, `SignupWeb.tsx`, `features/auth/AuthLayout.tsx`, `features/home/ChildrenSidebar.tsx`, `features/family/InvitationPage.tsx`, `features/doctorLink/viewer/ViewerHeader.tsx` y `shared/errorScreen/ErrorScreen.tsx` (todos en `frontend/src/`). Conservar tamaños y espacios. La vista del médico impresa sale siempre en la versión de fondo claro. Ajustar las pruebas que leen el texto «PediTrack».
- [X] T035 [P] [US3] `frontend/index.html` (`apple-touch-icon`), `site/src/seo.tsx` (lo mismo) y los dos manifiestos de `frontend/public/` con `?v=2` en los iconos. Prueba: `id`, `start_url` y `scope` sin cambios y todo icono nombrado existe.
- [X] T036 [P] [US3] PDF: el nombre como trazo en `frontend/src/features/pdfExport/document/PageFrame.tsx`; el icono sigue saliendo de `/icon-192.png`. Actualizar `HistoryDocument.test.tsx`.
- [X] T037 [P] [US3] Correo: nombre de un solo color en `backend/internal/family/invitation_email.html`; el icono conserva su dirección. Actualizar `emailcontent_test.go` si compara ese texto.
- [X] T038 [US3] Prueba `frontend/src/shared/ui/oldLogo.test.ts`: ningún archivo en uso de `frontend/src`, `frontend/public`, `site/src`, `site/public` ni la plantilla del correo contiene los trazos del logo anterior ni `Pedi<span` (FR-022, SC-005).
- [X] T039 [US3] Correr `scripts/e2e-local.sh e2e/registro-web.spec.ts e2e/autenticacion.spec.ts` y guardar capturas a 390 y 1280 px, en claro y en oscuro: registro, inicio de sesión, inicio, error, sin conexión y vista del médico (también impresa). Revisar los dibujos de instalación de `features/childDevice/phone/installArt.tsx`.

**Punto de control**: cero logos anteriores en uso. `crapper`, `dryer`, commit y push.

---

## Fase 6: Historia de Usuario 4 - Privacidad y documentos legales (Prioridad: P2)

**Objetivo**: las tres páginas del mock, con el texto de `legal/` intacto.

**Prueba Independiente**: compararlas con su mock y el texto visible con el de los archivos.

- [X] T040 [US4] Ajustar primero `site/e2e/legal.spec.ts`: índice que baja y abre la sección; en teléfono, dos abiertas y el resto cerradas; «Abrir todas»; al imprimir salen todas; llegar con `#seccion-7…` la abre; sin JavaScript todas abiertas; nota de borrador; `axe` y `checkWidths`.
- [X] T041 [US4] Prueba del texto literal en `site/src/content/content.test.ts`: el texto visible del aviso y de los términos es el de `legal/aviso-de-privacidad.md` y `legal/terminos-y-condiciones.md`, palabra por palabra (SC-009).
- [X] T042 [US4] Ajustar en `legal/privacidad-y-seguridad.md` **solo** las tres frases aprobadas por el dueño, tal como están en la tabla de R11.
- [X] T043 [US4] `site/src/pages/Privacy.tsx`, con prueba, desde `legal/privacidad-y-seguridad.md`: negritas como título y el resto como explicación; proveedores en tabla «Quién» y «Para qué»; personajes con ojos cerrados. Si el documento no trae las cinco secciones esperadas, el armado falla con un mensaje claro. Los corchetes se siguen mostrando y bloqueando producción. Conectarla en `site/src/pages.ts`.
- [X] T044 [US4] Plantilla de aviso y términos en `site/src/pages/Legal.tsx`: índice, fecha, nota de borrador y secciones en `<details open>` con los `id` de hoy.
- [X] T045 [US4] `site/src/legal.ts` con prueba (R10): cierra de la tercera en adelante hasta 820 px, abre la sección de la dirección o del índice, abre todas antes de imprimir y atiende «Abrir todas». `menu.ts` lo importa: el sitio sigue con **un solo script** (`site/index.html` es la plantilla de todas las páginas) y, si no hay documento legal, no hace nada. Ajustar la prueba de `menu.test.ts` que limita el peso: 3 KB comprimidos en total.

**Punto de control**: `SITE_ENV=production npm run build` sigue fallando por los pendientes del dueño. `crapper`, `dryer`, commit y push.

---

## Fase 7: Historia de Usuario 5 - Instalar, blog y página no encontrada (Prioridad: P3)

**Objetivo**: las páginas restantes.

**Prueba Independiente**: `/instalar`, el blog con las guías de muestra, un artículo y una dirección inexistente, junto a su mock.

- [X] T046 [US5] Ajustar primero `site/e2e/instalar-404.spec.ts` y `site/e2e/blog.spec.ts`: cuatro pasos por teléfono con la dirección de la app, guía más reciente destacada, blog con una sola guía sin huecos, blog ausente sin guías listas, estado 404, `axe` y `checkWidths`.
- [X] T047 [P] [US5] Pasos en `site/content/installSteps.ts` y página `site/src/pages/Install.tsx`, con sus ocho dibujos en `site/src/ui/art/install.tsx`. La dirección sale de `appOrigin`; el dibujo del icono usa `LogoMark`.
- [X] T048 [P] [US5] `site/src/pages/Blog.tsx`: listado con la primera destacada, artículo con «En esta guía», aviso fijo y «Sigue leyendo». Conservar los campos de `contracts/contenido.md` de la spec 080. Actualizar `Blog.test.tsx`.
- [X] T049 [P] [US5] `site/src/pages/NotFound.tsx`: la cápsula dormida como cero (adorno), el H1 y los enlaces a Funciones, Planes, Preguntas y el inicio.
- [X] T050 [US5] Actualizar los casos de estas páginas en `site/src/pages/interior.test.tsx`.

**Punto de control**: ninguna página usa ya el diseño anterior. `crapper`, `dryer`, commit y push.

---

## Fase 8: Pulido y aspectos transversales

- [X] T051 Imágenes para compartir (R14): plantillas nuevas en `site/src/pages/Og.tsx`, textos en `site/src/ogCards.ts` y `npm run build && npm run og`. Mismos nombres y 1200×630.
- [X] T052 **Enseñar al dueño las imágenes para compartir** (`site/public/og/`) y esperar su visto bueno antes del PR (no venían en el mock). Aprobadas por el dueño el 2026-12-29.
- [X] T053 Retirar de `site/src/ui/` y `site/src/theme.css` lo que ya nadie usa (`screens/`, `PhoneFrame.tsx`, `Card.tsx`, `SectionHeading.tsx`, `Page.tsx`, `layout/Breadcrumbs.tsx`, tokens y sombras). Comprobar antes cada uno con una búsqueda.
- [X] T054 Comparación final de las 11 clases de página con su mock a 390, 900 y 1440 px, y cerrar `referencia/desviaciones.md` (SC-001, SC-002).
- [X] T055 [P] Lighthouse móvil de todas las páginas: 95 o más en las cuatro notas. Anotar la tabla en `specs/112-rediseno-sitio/quickstart.md`, con la salvedad de Kaspersky (SC-004).
- [X] T056 [P] `mutator` una vez, sobre `logoShape.ts`, `menu.ts`, `legal.ts`, `characters.ts`, `ChildPicker.tsx` y `Privacy.tsx`; agregar las pruebas que falten.
- [X] T057 [P] Documentos: `site/CLAUDE.md` (mock vigente, cortes, letra, `npm run brand`, `legal.ts`), `frontend/CLAUDE.md` (`Wordmark`), `specs/005-identidad-visual-front-end/design-tokens.md` («Logo e iconos»), `specs/080-sitio-publico/referencia/desviaciones.md` (nota: sustituida por la 112), entrada en `FEATURES.md` y la de `BACKLOG.md` como hecha.
- [X] T058 Suite completa de quickstart.md una vez, en grupos paralelos, y `SITE_ENV=production npm run build` fallando solo por los pendientes del dueño.
- [X] T059 Abrir el PR a `develop` con capturas junto al mock y la lista de desviaciones. PR: https://github.com/Ulisesgtz/medic-track/pull/152
- [ ] T060 Pendiente del dueño, ya en DEV: instalar la app en un iPhone (borrando antes la anterior) y en un Android, recibir un aviso y un correo, y generar un PDF (SC-006). Dejarlo en `FEATURES.md` como paso pendiente.

---

## Qué tarea cubre cada requisito

| Requisitos | Tareas |
|---|---|
| FR-001, FR-002, FR-007 | T016, T021, T025–T027, T043, T044, T047–T049, T053, T054 |
| FR-003 | T012, T013, T014 |
| FR-004, FR-005, FR-006 | T003, T005, T009, T011 |
| FR-008, FR-009 | T021, T022 |
| FR-010, FR-011 | T026, T041, T042, T043 |
| FR-012, FR-013 | T014 |
| FR-014, FR-015 | T018, T019 |
| FR-016 a FR-020, FR-022 | T006, T007, T029–T039; T059 (una sola entrega) |
| FR-021 | T051, T052 |
| FR-023, FR-024, FR-026 | T002, T013, T016, T020, T045, T058 |
| FR-025, FR-027 | T010, T011, T016 y la primera tarea de cada historia |
| SC-001 a SC-009 | T054; T016; T023; T055; T038; T060; T002; T016; T041 |

---

## Dependencias y orden

```text
Fase 1 → Fase 2 → US1 → US2 ─┐
              │              ├→ Fase 8
              ├→ US3 ────────┤
              ├→ US4 ────────┤
              └→ US5 ────────┘
```

- **Fase 2** bloquea todo. Dentro: T005 y T006 → T007 → T008 → T012; T009 y T010 van en paralelo con ellas.
- **US1** va primero: fija las piezas que las demás páginas reutilizan.
- **US3** solo necesita T006 y T007 y toca otros archivos: puede avanzar a la par de cualquier página.
- **US2, US4 y US5** son independientes entre sí. Comparten `interior.test.tsx` y `pages.ts`: no editar esos dos a la vez.
- **T053** espera a que terminen todas las páginas; **T051**, a US1.

## Ejemplos de trabajo en paralelo

| Fase | A la vez |
|---|---|
| 1 | T003 y T004 |
| 2 | T009 y T010 |
| US1 | T018 y T019 |
| US2 | T025, T026 y T027 |
| US3 | T032, T033, T035, T036 y T037 |
| US5 | T047, T048 y T049 |
| 8 | T055, T056 y T057 |

Dos agentes nunca editan los mismos archivos. Como máximo, dos navegadores de prueba a la vez.

## Estrategia

1. **MVP**: fases 1, 2 y US1. Con eso se ve la portada real y se detecta temprano cualquier problema de letra, velocidad o anchos. **Se revisa, pero no se fusiona**: el sitio quedaría a medias (FR-007).
2. Seguir con US2 y US3, luego US4 y US5.
3. Un solo PR al terminar la fase 8.
