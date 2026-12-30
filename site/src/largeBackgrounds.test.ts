import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ogCards } from './ogCards.ts'
import { OgCard } from './pages/Og.tsx'
import { page, renderAll, renderDoc } from './test-utils.tsx'

// Los fondos grandes de marca van en celeste (`bg-sky`): el cian (`bright`) es solo para acentos (decisión del dueño, 2026-12-30).

/** Lo que pinta un fondo grande: encabezados, secciones, cierres y la caja de una página entera. */
const LARGE = 'header, section, footer, main, main > div, [role="img"][class*="w-[1200px]"]'

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('fondos grandes', () => {
  it('ninguna página ni imagen para compartir usa bg-bright de fondo grande', () => {
    const documents = [
      ...renderAll().map(({ page: built, html }) => [built.path, parse(html)] as const),
      ...ogCards().map((card) => [card.name, parse(renderToStaticMarkup(createElement(OgCard, { card })))] as const),
    ]
    const cyan = documents.flatMap(([name, doc]) => [...doc.querySelectorAll(LARGE)].filter((box) => box.classList.contains('bg-bright')).map((box) => `${name} ${box.tagName}`))
    expect(cyan).toEqual([])
  })

  it.each([
    ['/', 'header'],
    ['/', 'main > :first-child'],
    ['/', 'main > :last-child'],
    ['/funciones', 'header'],
    ['/funciones', 'main > :first-child'],
    ['/preguntas-frecuentes', 'main > :last-child'],
    ['/404', 'main > div'],
    ['/privacidad', '#lo-que-nunca-hacemos'],
  ])('en %s, «%s» va en celeste', (path, selector) => {
    expect(renderDoc(page(path)).doc.querySelector(selector)?.className).toContain('bg-sky')
  })

  it('la imagen para compartir del inicio va en celeste', () => {
    const html = renderToStaticMarkup(createElement(OgCard, { card: ogCards()[0] }))
    expect(parse(html).body.firstElementChild?.className).toContain('bg-sky')
  })
})
