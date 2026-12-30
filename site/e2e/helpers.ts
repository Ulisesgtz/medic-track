import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

// Lo que repiten las pruebas E2E de las páginas interiores (teléfono 390 y web 1440).

export const APP = 'https://app.pedi-track.com'

export const SIZES = [
  { name: 'teléfono', width: 390, height: 844 },
  { name: 'web', width: 1440, height: 900 },
] as const

export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.evaluate(() => document.fonts.ready)
}

/**
 * Sin violaciones de accesibilidad (WCAG 2 A y AA, contraste incluido). Lo marcado `data-decorative` (el «404» enorme, que el H1
 * repite con texto) queda fuera: WCAG 1.4.3 exime el texto que es pura decoración.
 */
export async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).exclude('[data-decorative]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([])
}

/** Nada se sale de la pantalla a los lados. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

/** Un solo H1, el de la página. */
export async function expectOneH1(page: Page, text: string) {
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('h1')).toHaveText(text)
}

/** Ninguna petición fuera de localhost (sin terceros, FR-016). */
export function trackOutsideRequests(page: Page): string[] {
  const outside: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol.startsWith('http')) outside.push(request.url())
  })
  return outside
}

/** Los anchos de la spec 112: teléfono, intermedio (821 a 1160) y web (desde 1161), con sus dos fronteras. */
export const WIDTHS = [390, 600, 768, 900, 1100, 1160, 1161, 1440]

/**
 * Las figuras (`data-figure`) visibles que no se ven completas: fuera de la pantalla a los lados o por arriba, recortadas por un
 * antecesor a los lados o por arriba, o con la cara tapada. Por abajo sí se vale: los personajes asoman detrás del borde.
 */
export async function cutFigures(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SLACK = 0.5
    const outside = (box: DOMRect, left: number, right: number, top: number) =>
      box.left < left - SLACK || box.right > right + SLACK || box.top < top - SLACK
    const clippers = (node: Element) => {
      const found: Element[] = []
      for (let up = node.parentElement; up && up !== document.body; up = up.parentElement)
        if (getComputedStyle(up).overflow !== 'visible') found.push(up)
      return found
    }
    const covered = (figure: Element) => {
      const face = figure.querySelector('[data-face]') ?? figure
      face.scrollIntoView({ block: 'center', behavior: 'instant' })
      const box = face.getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      const hit = document.elementFromPoint(x, y)
      // El enlace que cubre una tarjeta (su `::after`, transparente) no tapa a la vista: ahí el punto cae fuera de la caja del enlace.
      const own = hit?.getBoundingClientRect()
      const stretched = hit?.tagName === 'A' && !!figure.closest('article')?.contains(hit) && (x < own!.left || x > own!.right || y < own!.top || y > own!.bottom)
      // `scrollIntoView` también desplaza las cajas `overflow: hidden`: se regresan para no falsear la siguiente medida.
      for (const up of clippers(figure)) up.scrollTop = 0
      return !stretched && !(figure.closest('svg') ?? figure).contains(hit)
    }
    const problem = (figure: Element): string | null => {
      const box = figure.getBoundingClientRect()
      if (outside(box, 0, document.documentElement.clientWidth, -window.scrollY)) return 'fuera de la pantalla'
      const cut = clippers(figure).some((up) => {
        const frame = up.getBoundingClientRect()
        return outside(box, frame.left, frame.right, frame.top)
      })
      if (cut) return 'recortada por su caja'
      return covered(figure) ? 'tapada' : null
    }
    const figures = [...document.querySelectorAll('[data-figure]')].filter((figure) => figure.getBoundingClientRect().width > 0)
    const bad = figures.flatMap((figure) => {
      const found = problem(figure)
      return found ? [`${figure.getAttribute('data-figure')}: ${found}`] : []
    })
    window.scrollTo(0, 0)
    return bad
  })
}

/** En cada ancho: sin desbordes, un solo menú a la vista (la barra o «Menú») y ninguna figura cortada. Carga la página una vez. */
export async function checkWidths(page: Page, path: string, extra: number[] = []) {
  await open(page, path)
  for (const width of [...WIDTHS, ...extra]) {
    await page.setViewportSize({ width, height: 900 })
    await expectNoHorizontalOverflow(page)
    const menus = [page.getByRole('navigation', { name: 'Principal' }), page.locator('#menu-toggle')]
    const visible = await Promise.all(menus.map((menu) => menu.isVisible()))
    expect(visible.filter(Boolean), `un solo menú a ${width} px`).toHaveLength(1)
    expect(await cutFigures(page), `figuras a ${width} px`).toEqual([])
  }
}

/** La página se carga entera sin pedir nada fuera de localhost y sin dejar ninguna cookie. */
export async function expectOnlyOwnRequests(page: Page, path: string) {
  const outside = trackOutsideRequests(page)
  await page.goto(path, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  expect(outside).toEqual([])
  expect(await page.context().cookies()).toEqual([])
}

/** Con la letra al doble, los textos de `main` que quedan recortados por su caja o fuera de la pantalla. Cambia la página. */
export async function clippedAtDoubleText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>('body *')]
    const sizes = all.map((node) => parseFloat(getComputedStyle(node).fontSize))
    all.forEach((node, at) => (node.style.fontSize = `${sizes[at] * 2}px`))
    const found: string[] = []
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement!
      if (!node.textContent?.trim() || parent.closest('svg, .sr-only') || !parent.checkVisibility()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const box = range.getBoundingClientRect()
      if (box.right > window.innerWidth + 1 || box.left < -1) {
        found.push(node.textContent.trim())
        continue
      }
      for (let up: Element | null = parent; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflow === 'visible') continue
        const frame = up.getBoundingClientRect()
        if (box.left < frame.left - 1 || box.right > frame.right + 1 || box.bottom > frame.bottom + 1) {
          found.push(node.textContent.trim())
          break
        }
      }
    }
    return found
  })
}
