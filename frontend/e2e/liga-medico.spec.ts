import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { designs, expect, apiPost, seedChild, test } from './helpers'

// specs/105-liga-del-pediatra: a Tutor makes a read-only link for the doctor, the doctor opens it with no account, the family sees
// when it was opened and cuts it. Runs in both designs. Requires the backend with the fake mail/payments of scripts/e2e-local.sh.

const API = 'http://localhost:8080'

async function linkViaApi(request: APIRequestContext, token: string, childId: string, sections: string[], note: string | null = null) {
  const created = await apiPost(request, token, `/children/${childId}/doctor-links`, { sections, validity: '7d', note })
  return { id: created.link.id as string, token: created.token as string }
}

/** Opens the link as a doctor: a new context with no cookies, no session; every request URL is kept to check the token is never in one. */
async function openAsDoctor(browser: Browser, viewport: { width: number; height: number }, token: string) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto(`/medico#${token}`)
  return { context, page, urls }
}

const noTokenInUrls = (urls: string[], token: string) => expect(urls.filter((u) => u.includes(token))).toEqual([])

/** Makes a link with only one section: all four start chosen, and on the phone the form is in a sheet opened by a button. */
async function create(page: Page, isWeb: boolean, only: string) {
  if (!isWeb) await page.getByRole('button', { name: 'Crear liga', exact: true }).click()
  const form = page.getByRole('form', { name: 'Crear liga' })
  for (const name of ['Consultas', 'Ficha', 'Cartilla de vacunación', 'Crecimiento']) {
    if (name !== only) await form.getByRole('checkbox', { name }).uncheck()
  }
  await form.getByRole('button', { name: 'Crear liga', exact: true }).click()
}

for (const design of designs) {
  test.describe(`Liga para el médico — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('la familia crea la liga, el médico la abre sin cuenta, la familia ve la apertura y la corta', async ({ page, browser }) => {
      const owner = await seedChild(page)
      await page.goto(`/children/${owner.childId}/liga-medico`)
      await expect(page.getByText('Aún no hay ligas para el médico.')).toBeVisible()

      await create(page, design.isWeb, 'Consultas')
      const url = await page.getByLabel('Liga para el médico', { exact: true }).inputValue()
      expect(url).toMatch(/\/medico#[\w-]{40,}$/)
      const token = url.split('#')[1]
      await page.getByRole('button', { name: 'Listo', exact: true }).click()
      await expect(page.getByText('Aún no se abre')).toBeVisible()
      // The token is in no address of the family's own page either.
      expect(page.url()).not.toContain(token)

      const doctor = await openAsDoctor(browser, design.viewport, token)
      await expect(doctor.page.getByRole('heading', { name: 'Mateo Morales', level: 1 })).toBeVisible()
      await expect(doctor.page.getByText('Amoxicilina')).toBeVisible()
      await expect(doctor.page.getByText('Fiebre y tos')).toBeVisible()
      noTokenInUrls(doctor.urls, token)
      await doctor.context.close()

      await page.reload()
      await expect(page.getByText(/^Abierta por última vez:/)).toBeVisible()

      await page.getByRole('button', { name: 'Cortar liga' }).click()
      await page.getByRole('button', { name: 'Cortar', exact: true }).click()
      await page.getByRole('button', { name: /^Anteriores/ }).click()
      await expect(page.getByText(/^Cortada el/)).toBeVisible()

      const after = await openAsDoctor(browser, design.viewport, token)
      await expect(after.page.getByText('Esta liga ya no está disponible.')).toBeVisible()
      await after.page.reload()
      await expect(after.page.getByText('Esta liga ya no está disponible.')).toBeVisible()
      await after.context.close()
    })

    test('una liga solo con la ficha no muestra consultas, y una liga inventada se lee igual que una cortada', async ({ page, browser }) => {
      const owner = await seedChild(page)
      const link = await linkViaApi(page.context().request, owner.token, owner.childId, ['record'])

      const doctor = await openAsDoctor(browser, design.viewport, link.token)
      await expect(doctor.page.getByRole('heading', { name: 'Mateo Morales', level: 1 })).toBeVisible()
      await expect(doctor.page.getByRole('region', { name: 'Ficha' })).toBeVisible()
      await expect(doctor.page.getByText('Amoxicilina')).toHaveCount(0)
      await expect(doctor.page.getByRole('region', { name: 'Consultas' })).toHaveCount(0)
      await doctor.context.close()

      const fake = await openAsDoctor(browser, design.viewport, 'x'.repeat(43))
      await expect(fake.page.getByText('Esta liga ya no está disponible.')).toBeVisible()
      await fake.context.close()
    })

    test('la respuesta pública no se guarda ni deja rastro', async ({ page, request }) => {
      const owner = await seedChild(page)
      const link = await linkViaApi(page.context().request, owner.token, owner.childId, ['consultations'])
      const res = await request.post(`${API}/doctor-links/view`, { data: { token: link.token } })
      expect(res.status()).toBe(200)
      expect(res.headers()['cache-control']).toContain('no-store')
      expect(res.headers()['referrer-policy']).toBe('no-referrer')
      expect(res.headers()['x-robots-tag']).toContain('noindex')
    })
  })
}
