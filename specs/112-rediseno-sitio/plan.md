# Plan de Implementación: Rediseño del sitio público y logo único

**Rama**: `feature/112-rediseno-sitio` | **Fecha**: 2026-12-29 | **Especificación**: [spec.md](spec.md)

**Estado**: plan y las tres frases de «Privacidad y seguridad» (Principio II) **aprobados por el dueño el 2026-12-29**.

**Entrada**: Especificación de la funcionalidad desde `/specs/112-rediseno-sitio/spec.md`

## Resumen

El sitio público cambia de aspecto por completo, según el mock aprobado, y la cápsula con cara pasa a ser el logo único del sitio y de la app.

- **Sitio**: se conserva lo que no se ve (armado estático, contenido, buscadores, candados de producción) y se reescribe lo que se ve: colores, letra de títulos, piezas y las 11 clases de página. Sin dependencias nuevas y sin orígenes nuevos en la CSP.
- **Logo**: una sola definición con copia vigilada por una prueba, un componente `Wordmark` para el nombre y un comando que genera todos los iconos para los dos proyectos.
- **App**: solo cambia el logo. No hay cambios en el API, la base de datos ni los permisos; del backend, solo la plantilla del correo de invitación.
- **Entrega**: un solo PR, para que el sitio nunca se vea a medias.

Detalle en [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/) y [quickstart.md](quickstart.md).

## Contexto Técnico

**Lenguaje/Versión**: TypeScript 6 y React 19 en `site/` y `frontend/`; Go solo para la prueba de la plantilla del correo.

**Dependencias Principales**: las que ya están: Vite 8 y Tailwind 4 (sitio y app), `marked` (sitio), `@react-pdf/renderer` (PDF de la app). Se agrega un archivo, no un paquete: la letra Bagel Fat One (OFL 1.1, 24 KB).

**Almacenamiento**: N/A.

**Pruebas**: Vitest y Testing Library (90 % o más en los dos proyectos), Playwright con `axe` en Chromium y WebKit, `go test ./internal/family`.

**Plataforma Objetivo**: navegadores actuales en teléfono y computadora; sitio estático en Cloudflare Pages; app como PWA en iOS y Android.

**Tipo de Proyecto**: sitio estático más un cambio de marca en la aplicación web.

**Objetivos de Rendimiento**: contenido principal de la portada en menos de 2.5 s con 4G simulada (hoy, 1.5 s); CLS 0; Lighthouse móvil de 95 o más.

**Restricciones**: sin cookies ni terceros; todo se lee sin ejecutar scripts; contraste de 4.5:1; direcciones, anclas y textos legales sin cambios.

**Escala/Alcance**: 11 clases de página en tres anchos, 6 personajes, 5 iconos, unos 14 lugares de la app con logo.

## Verificación de la Constitución

*GATE: Debe aprobarse antes de la investigación de la Fase 0. Volver a verificar tras el diseño de la Fase 1.*

| Principio | Antes | Después del diseño |
|---|---|---|
| I. Registra, nunca interpreta | Pasa | Pasa. El aviso médico sigue en el pie de todas las páginas (FR-012); los datos de ejemplo no llevan valoraciones; `wording.test.ts` revisa también los textos nuevos |
| II. Privacidad | Pasa, con aviso | Pasa. Sin terceros, cookies ni CSP nueva. El aviso y los términos no cambian. Se reacomodan **tres frases** de «Privacidad y seguridad» sin cambiar lo que prometen (research, R11): la constitución pide la confirmación del dueño: **las aprobó el 2026-12-29** |
| III. Stack fijo | Pasa | Pasa. React y Tailwind; ninguna dependencia nueva |
| IV. Freemium | Pasa | Pasa. Precios y límites siguen comprobados contra la app |
| V. Simplicidad | Pasa | Pasa. Se reutiliza el armado del sitio; no se crea un paquete compartido; un solo script pequeño en el navegador, como hoy |
| VI. Pruebas | Pasa | Pasa. Cobertura de 90 % o más y E2E de cada página en CI, como hoy |

Sin violaciones que justificar.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/112-rediseno-sitio/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── logo.md
│   └── sitio.md
├── checklists/requirements.md
├── referencia/          # mock aprobado; aquí irá desviaciones.md
└── tasks.md             # lo crea /speckit-tasks
```

### Código Fuente (raíz del repositorio)

```text
site/
├── content/
│   ├── sampleChildren.ts, installSteps.ts     # NUEVOS
│   └── faq.ts, features.ts, plans.ts, blog/   # sin cambios
├── public/
│   ├── fonts/bagel-fat-one.woff2, OFL-BagelFatOne.txt   # NUEVOS
│   ├── favicon.svg, icon-*.png, apple-touch-icon.png    # generados
│   └── og/*.png                                         # regenerados
├── scripts/brand.ts                           # NUEVO: iconos de los dos proyectos
├── brand.lock.json                            # NUEVO: huellas
├── src/
│   ├── theme.css, styles.css                  # letra, cortes, tokens del sitio
│   ├── menu.ts                                # más simple
│   ├── legal.ts                               # NUEVO: secciones que se abren
│   ├── pages.ts                               # solo el h1 de «/»
│   ├── layout/                                # Header, Footer, MobileMenu, Layout
│   ├── ui/
│   │   ├── logoShape.ts                       # NUEVO: copia exacta de la app
│   │   ├── characters.ts, Peg.tsx             # NUEVOS
│   │   └── Logo, Button, Accordion, PageHead, PlanTable, art/
│   └── pages/                                 # las 11 clases, más Privacy.tsx
└── e2e/                                       # páginas, anchos, sin scripts

frontend/
├── public/                                    # iconos generados, manifiestos con ?v=2
├── index.html                                 # apple-touch-icon
└── src/
    ├── index.css                              # brand-tile y brand-half
    ├── shared/ui/logoShape.ts, Logo.tsx, Wordmark.tsx
    └── features/…, shared/…                   # los lugares de contracts/logo.md

backend/internal/family/invitation_email.html  # el nombre, de un solo color
legal/privacidad-y-seguridad.md                # tres frases (R11)
```

**Decisión de Estructura**: `site/` y `frontend/` siguen separados. Lo compartido son datos copiados y vigilados por `site/src/sync.test.ts`, como ya pasa con colores y precios.

## Orden de trabajo

Cada fase termina con pruebas, `crapper` y `dryer`, commit y push. El PR se abre al final.

| Fase | Qué | Historia |
|---|---|---|
| 0 | Copia de control de direcciones y datos para buscadores; actualizar con `develop` | — |
| 1 | Base: letra, colores, cortes de pantalla, `logoShape`, `Peg`, encabezado, menú y pie | todas |
| 2 | Portada | H1 |
| 3 | Funciones, Planes y Preguntas | H2 |
| 4 | Logo en la app, iconos, PDF y correo | H3 |
| 5 | Privacidad, aviso y términos | H4 |
| 6 | Instalar, blog, artículo y 404 | H5 |
| 7 | Imágenes para compartir; retirar el diseño y el logo anteriores; anchos, `axe`, Lighthouse; `mutator` una vez; `desviaciones.md`, `site/CLAUDE.md`, `FEATURES.md`, `design-tokens.md` | todas |

La fase 4 solo depende de `logoShape`, así que puede ir en paralelo con la 3, la 5 o la 6: toca otros archivos.

## Qué cubre cada requisito

| Requisitos | Dónde se resuelve |
|---|---|
| FR-001 a FR-003, FR-007 | Fases 1 a 6; R1, R2, R8; [contracts/sitio.md](contracts/sitio.md) |
| FR-004 a FR-006 | Fase 1; R3, R12, R13; tokens de [data-model.md](data-model.md) |
| FR-008, FR-009 | Fase 2; `h1` en `pages.ts` y la frase que falta (R16) |
| FR-010, FR-011 | El contenido no se mueve; R11 y la prueba de texto literal |
| FR-012, FR-013 | Pie de la fase 1; R15 |
| FR-014, FR-015 | `sampleChildren.ts` y `wording.test.ts` |
| FR-016 a FR-020, FR-022 | Fase 4; R4 a R7; [contracts/logo.md](contracts/logo.md) |
| FR-021 | Fase 7; R14 |
| FR-023, FR-024, FR-026 | Copia de control de la fase 0; R1, R9, R10 |
| FR-025, FR-027 | Todas las fases; [quickstart.md](quickstart.md) |

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| La letra nueva retrasa o mueve la portada | Precarga, letra de respaldo ajustada y medición en la fase 2, no al final |
| Figuras cortadas en anchos intermedios (pasó dos veces en el mock) | E2E que mide cada figura en ocho anchos |
| El logo se pierde en modo oscuro | Tokens que cambian con el tema; capturas en los dos modos |
| El icono instalado no cambia | Se documenta; el dueño lo prueba en sus teléfonos |
| Choques con la spec 110 en el inicio de la app | Actualizar con `develop` antes de la fase 4 |
| El PR es grande para revisar | Commits por fase, cada uno con sus capturas junto al mock |

## Seguimiento de Complejidad

Sin violaciones.
