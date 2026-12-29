import { expect, test } from '@playwright/test'
import { APP, checkWidths, cutFigures, expectNoAxeViolations, expectOnlyOwnRequests, open } from './helpers'

// Lo que comparten todas las páginas (spec 112): encabezado, menú y pie en los ocho anchos, sin terceros ni cookies.

const PAGES = [
  '/',
  '/funciones',
  '/planes',
  '/privacidad',
  '/preguntas-frecuentes',
  '/instalar',
  '/aviso-de-privacidad',
  '/terminos',
  '/no-existe',
]

for (const path of PAGES) {
  test(`${path}: cabe en los ocho anchos, con un solo menú, sin terceros ni cookies`, async ({ page }) => {
    await expectOnlyOwnRequests(page, path)
    await checkWidths(page, path)
  })
}

test('la ayuda de figuras detecta lo cortado y lo tapado, y acepta lo que asoma por abajo', async ({ page }) => {
  const figure = (name: string, style: string, frame = '') =>
    `<div style="overflow:hidden;width:200px;height:100px;position:relative;${frame}"><svg width="60" height="90" style="position:absolute;${style}">
      <g data-figure="${name}"><rect data-face width="60" height="90"/></g></svg></div>`
  await page.setContent(
    figure('entera', 'left:10px;top:10px') +
      figure('asoma', 'left:10px;top:40px') +
      figure('de-lado', 'left:170px;top:5px') +
      figure('sin-cabeza', 'left:10px;top:-20px') +
      `<div style="position:relative">${figure('tapada', 'left:10px;top:10px')}<div style="position:absolute;inset:0;background:white"></div></div>`,
  )
  expect(await cutFigures(page)).toEqual(['de-lado: recortada por su caja', 'sin-cabeza: recortada por su caja', 'tapada: tapada'])
})

for (const size of [
  { width: 390, login: false },
  { width: 900, login: true },
]) {
  test.describe(`menú a ${size.width} px`, () => {
    test.use({ viewport: { width: size.width, height: 844 } })

    test('abre en su lugar, sigue en orden tras la barra, y Escape regresa el foco', async ({ page, browserName }) => {
      await open(page, '/funciones')
      const banner = page.getByRole('banner')
      const toggle = page.locator('#menu-toggle')
      const menu = page.locator('#menu')
      await expect(banner.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible({ visible: size.login })
      await expect(menu).toBeHidden()
      await expect(toggle).toHaveText('Menú')
      await toggle.focus()
      await page.keyboard.press('Enter')
      await expect(toggle).toHaveText('Cerrar')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(menu.getByRole('link')).toHaveText(['Funciones', 'Planes', 'Familia', 'Privacidad', 'Preguntas', 'Iniciar sesión'])
      await expect(menu.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', `${APP}/login`)
      await expectNoAxeViolations(page)
      const next = await page.evaluate(() => {
        const focusable = [...document.querySelectorAll<HTMLElement>('a[href], button')].filter((node) => node.checkVisibility())
        return focusable[focusable.indexOf(document.activeElement as HTMLElement) + 1]?.textContent
      })
      expect(next).toBe('Funciones')
      // El WebKit de las pruebas no recorre enlaces con Tab (Safari pide Opción+Tab): se prueba la tecla en Chromium.
      if (browserName === 'chromium') {
        await page.keyboard.press('Tab')
        await expect(menu.getByRole('link', { name: 'Funciones' })).toBeFocused()
      } else {
        await menu.getByRole('link', { name: 'Funciones' }).focus()
      }
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(toggle).toBeFocused()
    })

    test('un enlace del panel lo cierra, aunque lleve a la misma página', async ({ page }) => {
      await open(page, '/')
      await page.locator('#menu-toggle').click()
      await page.locator('#menu').getByRole('link', { name: 'Familia' }).click()
      await expect(page.locator('#menu')).toBeHidden()
      await expect(page).toHaveURL(/#familia$/)
    })

    test.describe('sin JavaScript', () => {
      test.use({ javaScriptEnabled: false })

      test('«Menú» es un enlace que abre el panel', async ({ page }) => {
        await page.goto('/funciones')
        await expect(page.locator('#menu')).toBeHidden()
        await page.getByRole('link', { name: 'Menú', exact: true }).click()
        await expect(page.locator('#menu').getByRole('link', { name: 'Planes' })).toBeVisible()
      })
    })
  })
}

test.describe('web a 1440 px', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('el menú completo en la barra, con la página actual subrayada', async ({ page }) => {
    await open(page, '/planes')
    const nav = page.getByRole('navigation', { name: 'Principal' })
    await expect(nav.getByRole('link')).toHaveText(['Funciones', 'Planes', 'Familia', 'Privacidad', 'Preguntas'])
    await expect(nav.getByRole('link', { name: 'Planes' })).toHaveCSS('text-decoration-line', 'underline')
    await expect(nav.getByRole('link', { name: 'Funciones' })).toHaveCSS('text-decoration-line', 'none')
    await expect(page.locator('#menu-toggle')).toBeHidden()
  })
})
