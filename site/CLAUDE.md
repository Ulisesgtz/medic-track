# PediTrack — sitio público (`site/`)

El sitio de `pedi-track.com` (spec 080, `specs/080-sitio-publico/`): inicio, funciones, planes, privacidad y seguridad, preguntas frecuentes, instalar, blog, aviso de privacidad, términos y la 404. **Es independiente de la app**: no importa código de `frontend/` ni de `backend/` (solo las pruebas de sincronía los leen). La app vive en `app.pedi-track.com` y el sitio solo enlaza a ella.

**Regla de oro: los mocks de `specs/112-rediseno-sitio/referencia/` mandan** (sustituyen a los de la spec 080; el comportamiento de la 080 —SEO, direcciones, pendientes de producción— sigue vigente). Se construye tal cual el mock (estructura, textos, orden, tamaños); lo que se desvía va a `specs/112-rediseno-sitio/referencia/desviaciones.md` con su motivo, para que el dueño decida. Cortes: teléfono hasta 820 px, intermedio de 821 a 1160 (`tab:`) y web desde 1161 (`web:`), definidos en `src/theme.css`; las E2E miden a 390 y 1440.

## Cómo funciona

- **HTML estático, sin hidratar.** `npm run build` = `tsc --noEmit` → `vite build` (solo CSS de Tailwind y un solo script del navegador, `src/menu.ts`, que importa `src/legal.ts`; entre los dos, 3 KB comprimidos como mucho) → `scripts/prerender.ts` (dibuja cada página con `renderToStaticMarkup` y escribe `dist/<ruta>.html`: así Pages sirve `/<ruta>` sin mandarlo a `/<ruta>/`) → `scripts/seo-files.ts` (`robots.txt`, `sitemap.xml`, `_redirects`, `_headers`) → `scripts/production-check.ts`.
- **Vista previa vs producción**: `SITE_ENV=production` indexa; sin ella todas las páginas llevan `noindex` y las tres legales la nota «Borrador para revisión legal». Con `SITE_ENV=production` el build **falla a propósito** mientras queden pendientes (correos vacíos en `content/site.json`, corchetes `[ ]` en las páginas, `legal/estado.json` sin `reviewedByLawyer: true`). `SITE_AUDIT=1` omite esa revisión (solo para medir con Lighthouse; nunca se publica).
- Variables: `SITE_ENV`, `SITE_ORIGIN` (por omisión `https://pedi-track.com`), `SITE_APP_ORIGIN` (por omisión `appOrigin` de `site.json`), `SITE_DIST`, `SITE_BLOG_DIR` (solo las E2E del blog).
- **Direcciones**: cada página es `<ruta>.html` y `_redirects` no lleva reglas de barra final (haría un ciclo en Pages) ni de `www` (Pages no admite otro dominio como origen): `www` es una **regla de la zona de Cloudflare, paso obligatorio** de `DEPLOY.md`. Sí lleva `/Planes` → `/planes` (primera letra en mayúscula). `SITE_BLOG_DIR` es relativa a `site/`.
- **Sin terceros**: CSP estricta en `_headers`, Figtree y Bagel Fat One propias (`public/fonts/`), analítica solo de servidor (Cloudflare, ver `DEPLOY.md`).

## Mapa

| Qué | Dónde |
|---|---|
| Tabla de páginas (ruta, title ≤ 60, descripción ≤ 155, H1, schema, imagen OG, migas) | `src/pages.ts` (copiada del mock «Decisiones y SEO») |
| Qué páginas se escriben (blog solo con artículos `ready`) | `src/build.ts` |
| `<head>`: meta, Open Graph, JSON-LD | `src/seo.tsx` |
| Documento HTML completo | `src/render.tsx` |
| Páginas (un componente por ruta) | `src/pages/` (`Home`, `Features`, `Plans`, `Faq`, `Install`, `Privacy`, `Legal`, `Blog`, `NotFound`, `Og`) |
| «Privacidad y seguridad» | `src/pages/Privacy.tsx` + `src/content/privacy.ts`: cada sección del `.md` tiene su forma (listas de «**Título**. Explicación», tabla de proveedores, «Tus derechos» terminado en «a **correo**.»). **Si el documento cambia de forma, el armado falla** y dice qué falta |
| Aviso y Términos | `src/pages/Legal.tsx` (índice «Contenido» y secciones `<details open>`) + `src/legal.ts` en el navegador: hasta 820 px cierra de la tercera en adelante, abre la del #ancla, abre todas al imprimir y muestra «Abrir todas». Lo que se lee es el `.md` palabra por palabra (`content.test.ts`) |
| Instalar | `src/pages/Install.tsx`; los pasos en `content/installSteps.ts` (`{app}` es la dirección de la app) y sus dibujos, de adorno, en `src/ui/art/install.tsx` |
| Blog y artículo | `src/pages/Blog.tsx`; portadas en `src/ui/art/blog.tsx` (las tres guías tienen la suya por `slug`; una nueva lleva la genérica). La más reciente va destacada; si en la rejilla queda una sola, ocupa todo el renglón. Sus E2E compilan dos sitios aparte (`e2e/fixtures/blog`, puerto 4175, y `blog-one`, 4176) |
| Encabezado, menú y pie (las migas ya no se dibujan: solo van en los datos estructurados) | `src/layout/` |
| Encabezado de cada interior y la caja común (`BOX`), títulos con la letra de marca (Bagel Fat One: `font-display`, un solo peso) | `src/ui/PageHead.tsx`, `src/ui/Heading.tsx` (todo H1 y H2) |
| Piezas: botón, etiqueta, acordeón, lista con palomitas, tabla de planes, logo | `src/ui/` |
| Personajes (cuerpo de cápsula) y el selector de hijo de la portada | `src/ui/characters.ts`, `Peg.tsx`, `FamilyRow.tsx`, `ChildPicker.tsx` (datos de ejemplo en `content/sampleChildren.ts`); dibujos en `src/ui/art/` |
| Tokens y fuentes | `src/theme.css` (copia del `@theme` de la app), `public/fonts/`; los fondos grandes van en `bg-sky` (celeste) y `bright` es solo para acentos |
| Contenido editable | `content/site.json`, `content/installSteps.ts`, `content/faq.ts`, `content/features.ts`, `content/plans.ts`, `content/blog/*.md`, `../legal/*.md` + `../legal/estado.json`. La fecha de Términos y Aviso sale de `../backend/internal/legal/texts/versions.json` (`datedStatus`, spec 111) cuando su última versión no es borrador; con borrador, y en «Privacidad y seguridad», de `estado.json` |
| Imágenes para compartir (1200×630) | `src/pages/Og.tsx` + `src/ogCards.ts` (inicio: la familia; las demás: título y dos personajes o la portada de la guía; texto y caras a 72 px o más del borde); `scripts/og.ts` las fotografía a `public/og/` |
| Iconos y logo (spec 112) | `src/ui/logoShape.ts` (cápsula con cara y el nombre como trazo; idéntico al de la app, lo vigila `sync.test.ts`), `src/ui/Logo.tsx`, `scripts/brandArt.ts`; `npm run brand` (`scripts/brand.ts`) escribe los iconos del sitio y de la app y `brand.lock.json`; `src/brand.test.ts` los vigila |
| Scripts de compilación | `scripts/` (`prerender.ts`, `seo-files.ts`, `production-check.ts`, `og.ts`) |

## Cómo agregar una página

1. Una fila en `PAGES` de `src/pages.ts` con el title, la descripción, el H1, el schema, la `ogImage` (`/og/<nombre>.png`) y las migas **tal cual la tabla de SEO del mock** (o agregando su fila ahí primero), y su `component`.
2. El componente en `src/pages/` (`PageHead` y su caja `BOX`, `Heading` para todo H1 y H2, tokens de `@theme`; ningún color literal: `noColorLiterals.test.ts` lo vigila; sin lenguaje médico: `wording.test.ts`).
3. Enlázala en `src/layout/nav.ts` si va en el menú o el pie.
4. Su imagen: `npm run build && npm run og` (agrega su título y sus dos personajes en `TEMPLATE` de `src/ogCards.ts`); `src/og.test.ts` falla si falta el PNG.
5. Pruebas: unitaria de la página, E2E en `e2e/` (teléfono 390 y web 1440, axe sin violaciones, sin desbordes) y, si cambia el sitemap, `scripts/build-scripts.test.tsx`. `src/links.test.ts` revisa que sus enlaces existan.

## Cómo agregar un artículo del blog

1. `content/blog/<slug>.md` con el front matter de `specs/080-sitio-publico/contracts/contenido.md` (`title`, `description`, `datePublished`, `dateModified`, `ready`) y `## secciones`. La plantilla agrega el aviso «no es un consejo médico».
2. `ready: false` no se publica; **`ready: true` lo publica** (y, si es el primero, enciende `/blog` y el enlace «Blog»). Sin consejos ni afirmaciones médicas (Principio I).
3. Si el slug no está en la tabla de SEO, el build usa lo que dice el archivo; su imagen es `/og/blog-<slug>.png` (`npm run og`).
4. Un error de formato detiene el build con el archivo y la línea.

## Pruebas y comandos

```bash
cd site
npx tsc --noEmit && npx eslint .          # tipos y lint
npx vitest run --coverage                 # unitarias (umbral 90 %)
npm run build                             # genera dist/
npx playwright test                       # E2E en Chromium y WebKit (levanta vite preview solo)
npm run og                                # rehace public/og/*.png (después de npm run build)
npm run brand                             # rehace los iconos (sitio y app) y brand.lock.json; solo si cambia el logo
SITE_ENV=production npm run build         # falla a propósito mientras haya pendientes
npx vite preview --port 4180              # lo que se publica (config «site» de .claude/launch.json)
```

Las pruebas que guardan las reglas del sitio: `seo.test.tsx` (largos, un H1, JSON-LD), `sync.test.ts` (tokens y precios contra la app), `wording.test.ts` (Principio I), `noColorLiterals.test.ts`, `links.test.ts` (enlaces internos), `og.test.ts` (cada `og:image` existe), `scripts/production-check.test.ts`.
