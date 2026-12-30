import { FULL_PLAN } from '../content/plans.ts'
import { builtPages } from './build.ts'
import type { OgArt, OgCardData } from './pages/Og.tsx'
import { PAGES, type Page } from './pages.ts'
import type { CharacterId } from './ui/characters.ts'

// Lo que dice y dibuja la imagen para compartir de cada página (spec 112, R14). Títulos cortos: la plantilla da tres renglones como
// mucho. Los personajes son los del encabezado de cada página. Sin consejos ni afirmaciones médicas (Principio I).
const TEMPLATE: Record<string, { title: string; art: OgArt }> = {
  '/funciones': { title: 'Consultas, tomas, vacunas y crecimiento', art: pegs('mama', 'sofia') },
  '/planes': { title: `Gratis o Plan completo de ${FULL_PLAN.price} al año`, art: pegs('sofia', 'leo') },
  '/privacidad': { title: 'Tus datos son tuyos', art: { ...pegs('mama', 'leo'), eyes: 'closed' } },
  '/preguntas-frecuentes': { title: 'Respuestas sobre PediTrack', art: pegs('papa', 'mama') },
  '/blog': { title: 'Guías para organizar recetas, tomas y consultas', art: pegs('abuela', 'leo') },
  '/instalar': { title: 'Instala PediTrack en tu teléfono, paso a paso', art: pegs('leo', 'mateo') },
  '/aviso-de-privacidad': { title: 'Aviso de privacidad', art: pegs('abuela', 'mateo') },
  '/terminos': { title: 'Términos y condiciones', art: pegs('papa', 'mateo') },
}

function pegs(first: CharacterId, second: CharacterId) {
  return { kind: 'pegs' as const, who: [first, second] }
}

const nameOf = (page: Page) => page.ogImage.replace(/^\/og\//, '').replace(/\.png$/, '')

function cardFor(page: Page): OgCardData {
  const url = `pedi-track.com${page.path === '/' ? '' : page.path}`
  const name = nameOf(page)
  // El inicio: el H1 de la portada y la familia.
  if (page.path === '/') return { name, url, title: page.h1, art: { kind: 'family' } }
  const text = TEMPLATE[page.path]
  if (text) return { name, url, ...text }
  // Un artículo del blog: su título y su portada.
  return { name, url, title: page.h1, art: { kind: 'cover', slug: page.path.replace('/blog/', '') } }
}

/**
 * Una imagen por cada `ogImage` distinta que referencian la tabla de SEO y las páginas construidas (artículos nuevos incluidos). La
 * 404 comparte la del inicio.
 */
export function ogCards(pages: Page[] = [...PAGES, ...builtPages()]): OgCardData[] {
  const seen = new Set<string>()
  const cards: OgCardData[] = []
  for (const page of pages) {
    if (seen.has(page.ogImage)) continue
    seen.add(page.ogImage)
    cards.push(cardFor(page))
  }
  return cards
}
