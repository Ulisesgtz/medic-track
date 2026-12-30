# Modelo de Datos: Rediseño del sitio público y logo único

No hay base de datos, API ni migraciones. Son datos fijos que se compilan con el sitio y la app.

## Logo (`logoShape.ts`, igual en los dos proyectos)

| Campo | Qué es |
|---|---|
| `viewBox` | `0 0 64 64` |
| `tile` | placa: 64×64, esquina de 18 |
| `rotation` | −20° sobre el centro |
| `top`, `bottom` | trazos de las dos mitades de la cápsula |
| `eyes`, `smile` | dos círculos y un trazo |
| `small` | variante pequeña: cápsula más grande, ojos más grandes, sin sonrisa |
| `wordmark` | trazo de «PediTrack» y su `viewBox` |

Colores por versión, siempre por token:

| Versión | Placa | Mitad de arriba | Mitad de abajo | Cara |
|---|---|---|---|---|
| fondo claro (`light`) | `brand-tile` | blanco | `brand-half` | `on-bright` |
| fondo oscuro (`dark`) e iconos | `bright` | blanco | `confirmed` | `on-bright` |

| Token nuevo | Tema claro | Tema oscuro |
|---|---|---|
| `brand-tile` | `#04252b` | `#22d3ee` |
| `brand-half` | `#22d3ee` | `#047857` |

**Reglas**: ningún color escrito a mano en los componentes; los dos `logoShape.ts` idénticos; `site/brand.lock.json` coincide con la definición y con los iconos guardados.

## Personaje (`site/src/ui/characters.ts`)

| Campo | Valores |
|---|---|
| `id` | `abuela`, `papa`, `mama`, `sofia`, `mateo`, `leo` |
| `skin`, `hair`, `clothes` | tokens |
| `hairShape` | trazo del pelo (chongo, raya de lado, largo, dos chongos, corto, rizo) |
| `extra` | lentes (abuela), bigote (papá) o nada |
| `eyes` | abiertos o cerrados; se elige al dibujar, no es del personaje |

**Regla**: el aspecto se define una vez; ninguna página lo cambia (FR-006).

## Hijo de ejemplo (`site/content/sampleChildren.ts`)

`id`, `name`, `age`, `lastVaccine`, `lastMeasure`, `allergies`, `lastVisit`. Tres: Mateo (elegido al abrir), Sofía y Leo, con los textos del mock.

**Reglas**: inventados (FR-015); sin percentiles, valoraciones ni colores de alerta (FR-014). `wording.test.ts` los revisa.

## Paso de instalación (`site/content/installSteps.ts`)

`platform` (`ios` o `android`), `title`, `text`, `art`. Cuatro por plataforma. La dirección sale de `appOrigin`; nunca se escribe a mano.

## Contenido que ya existe y no cambia de forma

`content/plans.ts`, `content/features.ts`, `content/faq.ts`, `content/blog/*.md`, `content/site.json`, `src/pages.ts` y `legal/*.md`. Únicos cambios: el `h1` de `/` en `pages.ts` y tres líneas de `legal/privacidad-y-seguridad.md` (research, R11).

## Tokens propios del sitio

Se agregan a `theme.css` y a `SITE_ONLY`; la app no los tiene:

| Token | Valor | Uso |
|---|---|---|
| `copy` | `#2f4d54` | texto corrido |
| `copy-muted` | `#5b7980` | guion de «No incluido» y adornos; nunca texto |
| `skin-1`, `skin-2`, `skin-3` | `#d99a6c`, `#c98a5e`, `#b9754a` | piel |
| `hair-1`, `hair-2`, `hair-3` | `#3a1f17`, `#2a1a14`, `#e4e8ea` | pelo |
| `pen` | `#1d4ed8` | letra de la receta dibujada |
| `line-mint` | `#8fd9b8` | línea sobre menta |
| `tile-soft`, `tile-dark`, `track` | `#cfe3e7`, `#1b5561`, `#d5eef2` | dibujos de teléfono y barra de avance |

`bar`, `menu-row`, `tile` y las sombras de hoy se retiran si al final nada los usa.
