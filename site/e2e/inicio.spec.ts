import { expect, test, type Page } from '@playwright/test'
import { APP, checkWidths, expectNoAxeViolations, expectOneH1, expectOnlyOwnRequests, open } from './helpers'

// La portada (spec 112, Historia 1) en teléfono, intermedio y web, con y sin JavaScript.

const H1 = 'Lo que dijo el pediatra, siempre a la mano'
const SIZES = [
  { name: 'teléfono', width: 390, height: 844 },
  { name: 'intermedio', width: 900, height: 900 },
  { name: 'web', width: 1440, height: 900 },
]
const SECTIONS = [
  'De la receta en papel al aviso en tu teléfono',
  'Cada hijo con su propia ficha',
  'Todos ven quién dio cada toma',
  'La app anota.El pediatra decide.',
  'Empieza gratis con 1 hijo',
  'Antes de crear tu cuenta',
  'La próxima receta ya tiene dónde quedarse',
]
const picker = (page: Page) => page.locator('#hijos')
const child = (page: Page, name: string) => picker(page).getByRole('radio', { name })

/** Se ve la ficha de ese hijo y solo esa. */
async function expectCard(page: Page, name: string) {
  await expect(picker(page).getByRole('heading', { level: 3 })).toHaveText(name)
}

for (const size of SIZES) {
  test.describe(`inicio a ${size.width} px (${size.name})`, () => {
    test.use({ viewport: { width: size.width, height: size.height } })

    test('título, un solo H1 y las secciones del mock en orden', async ({ page }) => {
      await open(page, '/')
      await expect(page).toHaveTitle('PediTrack: app para registrar los medicamentos de tus hijos')
      await expectOneH1(page, H1)
      await expect(page.locator('main h2')).toHaveText(SECTIONS)
      for (const id of ['como', 'hijos', 'familia', 'privacidad', 'planes', 'preguntas']) await expect(page.locator(`section#${id}`)).toBeVisible()
    })

    test('«Crear cuenta gratis» lleva a /signup de la app y los botones miden 44 px o más', async ({ page }) => {
      await page.route(`${APP}/**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>app</title>' }))
      await open(page, '/')
      const signups = page.getByRole('link', { name: 'Crear cuenta gratis' })
      await expect(signups).toHaveCount(3)
      for (const link of await signups.all()) await expect(link).toHaveAttribute('href', `${APP}/signup`)
      await expect(page.getByRole('link', { name: 'Ver el Plan completo' })).toHaveAttribute('href', '/planes')
      await expect(page.getByRole('link', { name: 'Ver cómo funciona' })).toHaveAttribute('href', '#como')
      for (const name of ['Crear cuenta gratis', 'Ver el Plan completo', 'Ver cómo funciona']) {
        const box = await page.getByRole('link', { name }).first().boundingBox()
        expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44)
      }
      const first = await signups.first().boundingBox()
      expect((first?.y ?? 0) + (first?.height ?? 0)).toBeLessThan(size.height)
      await signups.first().click()
      await expect(page).toHaveURL(`${APP}/signup`)
    })

    test('axe (con el menú cerrado y abierto), sin terceros ni cookies', async ({ page }) => {
      await expectOnlyOwnRequests(page, '/')
      await expectNoAxeViolations(page)
      if (size.width < 1161) {
        await page.locator('#menu-toggle').click()
        await expectNoAxeViolations(page)
      }
    })

    test('las preguntas son acordeones: la primera abierta y las demás se abren al tocarlas', async ({ page }) => {
      await open(page, '/')
      const items = page.locator('#preguntas details')
      await expect(items.locator('summary')).toHaveText([
        '¿PediTrack sustituye al pediatra o da consejos médicos?',
        '¿Cómo se leen las recetas?',
        '¿Cuántos hijos puedo registrar?',
        '¿Qué pasa si dejo de pagar el Plan completo?',
      ])
      await expect(items.first()).toHaveAttribute('open', '')
      await expect(items.nth(1)).not.toHaveAttribute('open', '')
      await items.nth(1).locator('summary').click()
      await expect(items.nth(1)).toHaveAttribute('open', '')
    })

    test('la ficha por hijo: Mateo al abrir (también al recargar), con el dedo o ratón y con las flechas', async ({ page }) => {
      await open(page, '/')
      await expect(child(page, 'Mateo')).toBeChecked()
      await expectCard(page, 'Mateo')
      await picker(page).locator('label').getByText('Sofía').click()
      await expect(child(page, 'Sofía')).toBeChecked()
      await expectCard(page, 'Sofía')
      await expect(picker(page).getByText('20.4 kg y 115 cm')).toBeVisible()
      await child(page, 'Sofía').focus()
      await page.keyboard.press('ArrowRight')
      await expect(child(page, 'Leo')).toBeChecked()
      await expectCard(page, 'Leo')
      await page.keyboard.press('ArrowLeft')
      await expectCard(page, 'Sofía')
      await page.reload()
      await expect(child(page, 'Mateo')).toBeChecked()
      await expectCard(page, 'Mateo')
    })
  })
}

test('cabe en todos los anchos, sin figuras cortadas ni tapadas', async ({ page }) => {
  await checkWidths(page, '/', [821, 950, 1280, 1350])
})

test('con «reducir movimiento» no hay desplazamiento suave', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
})

test('a 390 px con la letra al 200 % no se corta ningún texto', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/')
  const clipped = await page.evaluate(() => {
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
  expect(clipped).toEqual([])
})

test.describe('sin JavaScript', () => {
  test.use({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false })

  test('se lee todo, Mateo sale elegido, se puede cambiar de hijo y el menú abre', async ({ page }) => {
    await page.goto('/')
    await expectOneH1(page, H1)
    await expect(page.locator('main h2')).toHaveText(SECTIONS)
    await expectCard(page, 'Mateo')
    await picker(page).locator('label').getByText('Leo').click()
    await expectCard(page, 'Leo')
    await expect(picker(page).getByText('7.1 kg y 65 cm')).toBeVisible()
    await page.locator('#preguntas details').nth(2).locator('summary').click()
    await expect(page.locator('#preguntas details').nth(2)).toHaveAttribute('open', '')
    await page.locator('a#menu-toggle').click()
    await expect(page.locator('#menu').getByRole('link', { name: 'Planes' })).toBeVisible()
  })
})

test('el HTML trae el title, la descripción, el canonical y el único H1 sin ejecutar nada', async ({ request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('<title>PediTrack: app para registrar los medicamentos de tus hijos</title>')
  expect(html).toContain('name="description"')
  expect(html).toContain('rel="canonical" href="https://pedi-track.com/"')
  expect(html.match(/<h1[ >]/g)).toHaveLength(1)
  expect(html).toContain('Crear cuenta gratis')
  expect(html).toContain('application/ld+json')
  expect(html).toContain('noindex')
})
