import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { builtPages } from './build.ts'
import { ogCards } from './ogCards.ts'
import { OgCard, sinkFor, stretchFor } from './pages/Og.tsx'
import { CHARACTERS, type CharacterId } from './ui/characters.ts'
import { WORDMARK } from './ui/logoShape.ts'
import { PAGES } from './pages.ts'
import { renderAll } from './test-utils.tsx'

// Las imágenes para compartir (R5, T035): cada `og:image` del HTML apunta a un PNG de 1200×630 que existe en public/og/.

const OG_DIR = resolve(process.cwd(), 'public', 'og')

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file)
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe('imágenes para compartir', () => {
  it('cada og:image del HTML construido existe en public/og/ y mide 1200×630', () => {
    const images = new Set<string>()
    for (const { html } of renderAll({ SITE_ENV: 'production' })) {
      const match = /<meta property="og:image" content="https:\/\/pedi-track\.com(\/og\/[^"]+\.png)"/.exec(html)
      expect(match).not.toBeNull()
      images.add(match![1])
    }
    expect(images.size).toBeGreaterThan(5)
    for (const image of images) {
      const file = join(OG_DIR, image.replace('/og/', ''))
      expect(existsSync(file), `${image} no existe en public/og/`).toBe(true)
      expect(pngSize(file)).toEqual({ width: 1200, height: 630 })
    }
  })

  it('cada ogImage de la tabla de SEO (artículos en borrador incluidos) también existe', () => {
    for (const page of PAGES) expect(existsSync(join(OG_DIR, page.ogImage.replace('/og/', ''))), page.ogImage).toBe(true)
  })

  it('hay una tarjeta por cada imagen distinta y la 404 comparte la del inicio', () => {
    const cards = ogCards()
    const names = cards.map((card) => card.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names[0]).toBe('inicio')
    expect(new Set(PAGES.map((page) => page.ogImage)).size).toBe(names.length)
    expect(PAGES.find((page) => page.path === '/404')?.ogImage).toBe('/og/inicio.png')
  })

  const card = (name: string) => ogCards().find((candidate) => candidate.name === name)!
  const draw = (name: string) => {
    const html = renderToStaticMarkup(createElement(OgCard, { card: card(name) }))
    return new DOMParser().parseFromString(html, 'text/html')
  }
  const figures = (name: string) => [...draw(name).querySelectorAll('[data-figure]')].map((figure) => figure.getAttribute('data-figure'))

  it('cada tarjeta lleva título y dirección; la del inicio, el H1 de la portada', () => {
    for (const one of ogCards()) {
      expect(one.title.length).toBeGreaterThan(3)
      expect(one.url.startsWith('pedi-track.com')).toBe(true)
      expect(draw(one.name).body.textContent).toContain(one.title)
      expect(draw(one.name).body.textContent).toContain(one.url)
    }
    expect(card('inicio').title).toBe(PAGES[0].h1)
    expect(card('planes').title).toContain('MX$499')
  })

  it('un artículo nuevo y listo recibe su propia tarjeta, con la portada genérica', () => {
    const extra = { ...PAGES.find((page) => page.path === '/blog/organizar-recetas-hijos')!, path: '/blog/otra-guia', ogImage: '/og/blog-otra-guia.png', h1: 'Otra guía' }
    const found = ogCards([...PAGES, extra]).find((candidate) => candidate.name === 'blog-otra-guia')!
    expect(found).toMatchObject({ title: 'Otra guía', url: 'pedi-track.com/blog/otra-guia', art: { kind: 'cover', slug: 'otra-guia' } })
    expect(renderToStaticMarkup(createElement(OgCard, { card: found }))).toContain('data-cover="generic"')
    expect(builtPages().length).toBeGreaterThan(0)
  })

  it('el inicio lleva a la familia completa; las demás, dos personajes o la portada de su guía', () => {
    expect(figures('inicio')).toEqual(['abuela', 'papa', 'mama', 'sofia', 'mateo', 'leo'])
    for (const one of ogCards().slice(1)) {
      if (one.art.kind === 'cover') expect(draw(one.name).querySelector(`[data-cover="${one.art.slug}"]`)).not.toBeNull()
      else expect(figures(one.name), one.name).toHaveLength(2)
    }
    expect(figures('privacidad')).toEqual(['mama', 'leo'])
    expect(draw('privacidad').querySelectorAll('circle.fill-ink')).toHaveLength(0) // ojos cerrados
    expect(figures('instalar')).not.toEqual(figures('funciones'))
  })

  it('la boca de cada personaje queda dentro de la zona segura de 72 px, con cualquiera de los anchos', () => {
    for (const who of Object.keys(CHARACTERS) as CharacterId[]) {
      for (const width of [160, 190]) {
        const scale = width / 140
        const mouth = 630 + sinkFor(who, width) - (CHARACTERS[who].body + 50 - 85) * scale
        expect(mouth, `${who} a ${width}`).toBeLessThanOrEqual(630 - 72)
        expect(sinkFor(who, width)).toBeLessThanOrEqual(50 * scale) // nunca se hunde más que su base redonda
      }
    }
  })

  it('todos asoman cortados por el borde: al bebé, que flotaba, se le alarga el cuerpo sin moverle la cara', () => {
    for (const who of Object.keys(CHARACTERS) as CharacterId[]) {
      for (const width of [160, 190]) expect(sinkFor(who, width) + stretchFor(who, width), `${who} a ${width}`).toBeGreaterThan(0)
    }
    expect([stretchFor('leo', 160), stretchFor('leo', 190), stretchFor('sofia', 160)]).toEqual([20, 0, 0])
    const leo = draw('inicio').querySelector('[data-figure="leo"]')!.closest('svg')!
    expect(leo.getAttribute('viewBox')).toBe('-20 -24 140 186.5')
    expect(leo.parentElement!.style.marginBottom).toBe('-16px')
  })

  it('las dos llevan el nombre como trazo, no con la letra de la página (spec 112, R4)', () => {
    for (const card of [ogCards()[0], ogCards()[1]]) {
      const html = renderToStaticMarkup(createElement(OgCard, { card }))
      expect(html).toContain(WORDMARK.d)
      expect(html).not.toContain('>Track<')
    }
  })
})
