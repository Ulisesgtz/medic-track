import { expect, test } from '@playwright/test'
import { SIZES, clippedAtDoubleText, expectNoAxeViolations, expectNoHorizontalOverflow, expectOneH1, open, trackOutsideRequests } from './helpers'

// Privacidad y seguridad, Aviso de privacidad y Términos a 390 y 1440 px, en Chromium y WebKit (specs/080, Historia 3).

const DOCS = [
  { path: '/privacidad', title: 'Privacidad y seguridad en PediTrack: tus datos son tuyos', h1: 'Privacidad y seguridad en PediTrack, explicadas en simple', first: 'Lo que sí hacemos' },
  { path: '/aviso-de-privacidad', title: 'Aviso de privacidad | PediTrack', h1: 'Aviso de privacidad', first: '1. Responsable' },
  { path: '/terminos', title: 'Términos y condiciones | PediTrack', h1: 'Términos y condiciones', first: '1. Quiénes somos y aceptación' },
]

for (const size of SIZES) {
  test.describe(`a ${size.width} px (${size.name})`, () => {
    test.use({ viewport: { width: size.width, height: size.height } })

    for (const doc of DOCS) {
      test.describe(doc.path, () => {
        test('título, un H1, la fecha, las secciones y la nota de borrador de la vista previa', async ({ page }) => {
          await open(page, doc.path)
          await expect(page).toHaveTitle(doc.title)
          await expectOneH1(page, doc.h1)
          await expect(page.getByText('Última actualización:')).toBeVisible()
          await expect(page.getByRole('heading', { level: 2, name: doc.first })).toBeVisible()
          await expect(page.getByRole('note')).toContainText('Borrador para revisión legal')
          await expect(page.getByRole('navigation', { name: 'Migas de pan' })).toHaveCount(0)
        })

        test('axe, sin desbordes y sin terceros', async ({ page }) => {
          const outside = trackOutsideRequests(page)
          await open(page, doc.path)
          await expectNoAxeViolations(page)
          await expectNoHorizontalOverflow(page)
          expect(outside).toEqual([])
        })
      })
    }

    test('el pie lleva a cada documento', async ({ page }) => {
      await open(page, '/')
      const footer = page.locator('footer')
      await footer.getByRole('link', { name: 'Privacidad', exact: true }).click()
      await expect(page).toHaveURL(/\/privacidad$/)
      await page.locator('footer').getByRole('link', { name: 'Aviso de privacidad' }).click()
      await expect(page).toHaveURL(/\/aviso-de-privacidad$/)
      await page.locator('footer').getByRole('link', { name: 'Términos' }).click()
      await expect(page).toHaveURL(/\/terminos$/)
    })

    test('el menú lleva a Privacidad', async ({ page }) => {
      await open(page, '/funciones')
      if (size.width < 1161) {
        await page.locator('#menu-toggle').click()
        await page.locator('#menu').getByRole('link', { name: 'Privacidad' }).click()
      } else {
        await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Privacidad' }).click()
      }
      await expect(page).toHaveURL(/\/privacidad$/)
    })

    test('privacidad enlaza al aviso de privacidad desde su texto', async ({ page }) => {
      await open(page, '/privacidad')
      await page.locator('main article').getByRole('link', { name: 'Aviso de privacidad' }).click()
      await expect(page).toHaveURL(/\/aviso-de-privacidad$/)
    })

    test('con la letra al 200 % no se recorta nada', async ({ page }) => {
      for (const doc of DOCS) {
        await open(page, doc.path)
        expect(await clippedAtDoubleText(page)).toEqual([])
      }
    })

    for (const path of ['/aviso-de-privacidad', '/terminos']) {
      test(`${path}: el índice «Contenido» salta a la sección y la abre`, async ({ page }) => {
        await open(page, path)
        const index = page.getByRole('navigation', { name: 'Contenido' })
        await expect(index).toBeVisible()
        const link = index.getByRole('link').nth(6)
        const id = (await link.getAttribute('href'))!.slice(1)
        await link.click()
        await expect(page).toHaveURL(new RegExp(`#${id}$`))
        const section = page.locator(`[id="${id}"]`)
        await expect(section).toHaveAttribute('open', '')
        await expect(section.locator('summary')).toBeInViewport()
      })
    }

    test('el índice vuelve a abrir la sección cuya ancla ya está en la dirección', async ({ page }) => {
      await open(page, '/aviso-de-privacidad')
      const link = page.getByRole('navigation', { name: 'Contenido' }).getByRole('link', { name: '7. Conservación y eliminación' })
      const section = page.locator('[id="seccion-7-conservacion-y-eliminacion"]')
      await link.click()
      await section.locator('summary').click()
      await expect(section).not.toHaveAttribute('open', '')
      await link.click()
      await expect(section).toHaveAttribute('open', '')
    })

    test('llegar con #ancla abre esa sección y la deja a la vista', async ({ page }) => {
      await open(page, '/aviso-de-privacidad#seccion-7-conservacion-y-eliminacion')
      const section = page.locator('[id="seccion-7-conservacion-y-eliminacion"]')
      await expect(section).toHaveAttribute('open', '')
      await expect(section.locator('summary')).toBeInViewport()
    })

    if (size.width === 1440) {
      test('en la computadora todas las secciones salen abiertas y no hay «Abrir todas»', async ({ page }) => {
        await open(page, '/terminos')
        await expect(page.locator('main details:not([open])')).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Abrir todas' })).toBeHidden()
      })
    } else {
      test('en el teléfono quedan dos abiertas y «Abrir todas» abre el resto', async ({ page }) => {
        await open(page, '/aviso-de-privacidad')
        const sections = page.locator('main details')
        const total = await sections.count()
        await expect(page.locator('main details[open]')).toHaveCount(2)
        await expect(page.locator('main details:not([open])')).toHaveCount(total - 2)
        const button = page.getByRole('button', { name: 'Abrir todas' })
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await button.click()
        await expect(page.locator('main details[open]')).toHaveCount(total)
        await expect(button).toBeHidden()
      })

      test('al imprimir salen todas', async ({ page }) => {
        await open(page, '/terminos')
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
        await expect(page.locator('main details:not([open])')).toHaveCount(0)
      })
    }
  })
}

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })

  test('todas las secciones salen abiertas y no hay un botón inútil', async ({ page }) => {
    await open(page, '/aviso-de-privacidad')
    await expect(page.locator('main details')).not.toHaveCount(0)
    await expect(page.locator('main details:not([open])')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Abrir todas' })).toBeHidden()
  })
})
