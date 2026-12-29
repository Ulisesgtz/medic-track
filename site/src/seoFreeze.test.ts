import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { redirects, robotsTxt, sitemapXml } from '../scripts/seo-files.ts'
import { builtPages } from './build.ts'
import { loadArticles } from './content/blog.ts'
import { PAGES, type Page } from './pages.ts'
import { renderPage } from './render.tsx'
import { ASSETS, site } from './test-utils.tsx'

// Spec 112 (FR-023, SC-007): el rediseño no cambia lo que leen los buscadores. `__fixtures__/seo-antes.json` se tomó del sitio
// ANTES de tocarlo y no se regenera: si esta prueba falla, lo que está mal es el cambio.

const BEFORE = JSON.parse(readFileSync(resolve(process.cwd(), 'src/__fixtures__/seo-antes.json'), 'utf8')) as Snapshot
/** La única diferencia admitida: el H1 de la portada (FR-008). Cuando T022 lo cambie, esto pasa a ser solo el nuevo. */
const HOME_H1 = [BEFORE.pages['/'].h1, 'Lo que dijo el pediatra, siempre a la mano']

interface PageSnapshot {
  title: string
  description: string | null
  canonical: string | null
  robots: string | null
  previewRobots: string | null
  ogImage: string | null
  h1: string
  jsonLd: Array<{ type: string; data: unknown }>
  ids: string[]
}

interface Snapshot {
  pages: Record<string, PageSnapshot>
  sitemap: string
  robots: string
  redirects: string
}

function published(path: string, ids: string[]): string[] {
  if (path === '/') return ids.filter((id) => id === 'familia')
  return ids.filter((id) => !['menu', 'menu-toggle'].includes(id) && !id.endsWith('-titulo'))
}

/** Lo del `<head>`: todo menos el H1 y los ids, que se comparan aparte. */
const head = (page: PageSnapshot) => Object.fromEntries(Object.entries(page).filter(([key]) => key !== 'h1' && key !== 'ids'))

const ORIGIN = 'https://pedi-track.com'

/** Las páginas fijas y las del blog con las guías de muestra, para no depender de qué artículos estén listos. */
const pages = builtPages(PAGES, loadArticles(resolve(process.cwd(), 'e2e/fixtures/blog')))

function parse(page: Page, env: Record<string, string>) {
  const html = renderPage(page, { site: site({ hasBlog: true }, env), assets: ASSETS, article: page.article })
  return new DOMParser().parseFromString(html, 'text/html')
}

function snapshotPage(page: Page): PageSnapshot {
  const doc = parse(page, { SITE_ENV: 'production' })
  const attr = (selector: string, name: string) => doc.querySelector(selector)?.getAttribute(name) ?? null
  return {
    title: doc.title,
    description: attr('meta[name="description"]', 'content'),
    canonical: attr('link[rel="canonical"]', 'href'),
    robots: attr('meta[name="robots"]', 'content'),
    previewRobots: parse(page, {}).querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
    ogImage: attr('meta[property="og:image"]', 'content'),
    h1: [...doc.querySelectorAll('h1')].map((node) => node.textContent).join(' | '),
    jsonLd: [...doc.querySelectorAll('script[type="application/ld+json"]')].map((node) => {
      const data = JSON.parse(node.textContent ?? '') as { '@type'?: string; '@graph'?: Array<{ '@type': string }> }
      return { type: data['@type'] ?? (data['@graph'] ?? []).map((entry) => entry['@type']).join('+'), data }
    }),
    ids: [...doc.querySelectorAll('[id]')].map((node) => node.id),
  }
}

const now: Snapshot = {
  pages: Object.fromEntries(pages.map((page) => [page.path, snapshotPage(page)])),
  sitemap: sitemapXml(ORIGIN, pages),
  robots: robotsTxt(ORIGIN),
  redirects: redirects('https://app.pedi-track.com', pages),
}

describe('lo que leen los buscadores no cambia con el rediseño', () => {
  it('son las mismas páginas', () => {
    expect(Object.keys(now.pages)).toEqual(Object.keys(BEFORE.pages))
  })

  it.each(Object.keys(BEFORE.pages))('%s: title, descripción, canonical, robots, datos estructurados e imagen', (path) => {
    expect(head(now.pages[path])).toEqual(head(BEFORE.pages[path]))
  })

  it.each(Object.keys(BEFORE.pages))('%s: el mismo H1 (salvo el de la portada)', (path) => {
    expect(path === '/' ? HOME_H1 : [BEFORE.pages[path].h1]).toContain(now.pages[path].h1)
  })

  // Subconjunto, no igualdad: el diseño nuevo agrega ids, pero ninguna ancla publicada puede desaparecer. No lo son los ids de la
  // interfaz (menú, títulos de aria-labelledby) y en la portada la única publicada es `/#familia` (contracts/sitio.md).
  it.each(Object.keys(BEFORE.pages))('%s: siguen existiendo todas las anclas publicadas', (path) => {
    expect(now.pages[path].ids).toEqual(expect.arrayContaining(published(path, BEFORE.pages[path].ids)))
  })

  it('sitemap.xml, robots.txt y _redirects', () => {
    expect(now.sitemap).toBe(BEFORE.sitemap)
    expect(now.robots).toBe(BEFORE.robots)
    expect(now.redirects).toBe(BEFORE.redirects)
  })
})
