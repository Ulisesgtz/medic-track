# Contrato: aspecto del sitio

Completa a `specs/080-sitio-publico/contracts/rutas.md` y `contenido.md`, que siguen vigentes: direcciones, anclas, buscadores y formato del blog **no cambian**.

## Lo que no puede cambiar

- La lista de direcciones, sus `title`, descripciones, `canonical`, datos estructurados y `sitemap.xml`. Una prueba los compara con una copia tomada antes de empezar.
- Las anclas publicadas: `/#familia`, `/funciones#<id>` (los de `content/features.ts`), temas de Preguntas y secciones legales.
- La CSP de `_headers`: sin orígenes nuevos.
- Únicas excepciones: el `h1` de `/` y las imágenes para compartir, que conservan su nombre.

## Títulos

| | hasta 820 | 821 a 1160 | desde 1161 |
|---|---|---|---|
| H1 de la portada | 48 | 62 | 84 |
| H2 de la portada | 38 | 46 | 58 |
| H1 de las interiores | 38 | 46 | 60 |
| H2 de las interiores | 36 | 42 | 52 |
| Margen lateral | 20 | 40 | 40, dentro de 1280 |

Título: Bagel Fat One 400. Todo lo demás: Figtree. El mock manda si algo difiere.

## Piezas compartidas

| Pieza | Qué garantiza |
|---|---|
| `Header` | «Saltar al contenido», logo, menú, «Iniciar sesión». Recibe el tono (cian, tinta o claro) y con él elige logo y foco |
| Panel del menú | se despliega en su lugar; «Menú» / «Cerrar»; Escape cierra y regresa el foco; sin script abre con `#menu` |
| `Footer` | los cinco del menú con el mismo nombre y orden, Instalar, Blog si hay guías, los legales, contactos configurados y el aviso médico |
| `PageHead` | encabezado de las interiores: H1, apoyo, anclas y figuras |
| `Peg` | personaje; siempre adorno |
| `Accordion` | `<details>` con la flecha del mock |
| `Button` | relleno (tinta o cian según el fondo) o con borde; 44 px o más |

## Páginas

| Página | Mock | Datos |
|---|---|---|
| `Home` | `AppWeb`, `AppTelefono` | `plans`, `faq`, `sampleChildren` |
| `Features` | `Funciones*` | `features` |
| `Plans` | `Planes*` | `plans`, `faq` |
| `Install` | `Instalar*` | `installSteps`, `appOrigin` |
| `Privacy` (deja de usar la plantilla `Legal`) | `Privacidad*` | `legal/privacidad-y-seguridad.md` |
| `Faq` | `Preguntas*` | `faq` |
| `BlogIndex`, `BlogArticle` | `Blog*`, `Articulo*` | `content/blog/*.md` |
| `Legal` (aviso y términos) | `Legal*` | `legal/*.md` |
| `NotFound` | `Error404*` | — |

**Privacidad**: el mock supone cinco secciones. Si el documento cambia de estructura, el armado falla con un mensaje claro en vez de publicar una página incompleta.

**Blog**: la guía más reciente va destacada; con una sola, sin rejilla debajo ni «Sigue leyendo».

## Scripts del navegador

Uno solo, con dos módulos: `menu.ts` y `legal.ts` (research, R9 y R10). Sin ellos, todo se lee y se navega.
