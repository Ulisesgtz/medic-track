import { describe, expect, it } from 'vitest'
import { parseArticle } from './content/blog.ts'
import { builtPages, siteContext } from './build.ts'
import { PAGES } from './pages.ts'
import { renderPage } from './render.tsx'
import { ASSETS } from './test-utils.tsx'

// Todas las páginas usan la misma letra en sus títulos (spec 112) y ninguna dibuja migas visibles.

const article = parseArticle(
  'organizar-recetas-hijos.md',
  '---\ntitle: Guía\ndescription: Una.\ndatePublished: 2026-12-01\ndateModified: 2026-12-01\nready: true\n---\n\nEntrada.\n\n## Parte\n\nTexto.\n',
)

const docs = builtPages(PAGES, [article]).map((page) => ({
  path: page.path,
  doc: new DOMParser().parseFromString(renderPage(page, { site: siteContext({}, true), assets: ASSETS, article: page.article }), 'text/html'),
}))

describe.each(docs)('$path', ({ doc }) => {
  it('todos sus H1 y H2 llevan la letra de títulos, sin negritas de título viejo', () => {
    const titles = [...doc.querySelectorAll('main h1, main h2')]
    expect(titles.length).toBeGreaterThan(0)
    const other = titles.filter((title) => !title.classList.contains('font-display') || title.classList.contains('font-black'))
    expect(other.map((title) => title.textContent)).toEqual([])
  })

  it('no dibuja migas ni usa el corte md:', () => {
    expect(doc.querySelector('nav[aria-label="Migas de pan"]')).toBeNull()
    expect([...doc.querySelectorAll('[class*="md:"]')]).toEqual([])
  })
})
