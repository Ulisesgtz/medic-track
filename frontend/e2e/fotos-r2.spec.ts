import type { Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { PNG_BASE64, allowClerkOn, apiPost, designs, expect, queryDb, seedChild, test, vaccinePhotoViaApi } from './helpers'

// specs/084-fotos-cifradas-r2: the photos live encrypted in a bucket, not in the database, and nothing changes for the person
// who uses the app; if the bucket does not answer when saving, nothing is saved and the form keeps what was typed. Against the
// API started with PHOTOS_DRIVER=memory (scripts/e2e-local.sh, CI): the bucket is in the process, and a header that exists only
// with that driver puts it down for the requests that carry it, at 390 and 1280 px.

const API = 'http://localhost:8080'

const photoBytes = () => Buffer.from(PNG_BASE64, 'base64')

const DOWN = { 'X-Test-Photo-Storage': 'down' }

/**
 * Puts the bucket down for what this page asks the API, and only this page: the header exists only with the memory driver and
 * the tests running beside this one keep finding the bucket up. `bucketUp` takes it away.
 */
async function bucketDown(page: Page) {
  await page.route(`${API}/**`, (route) => route.continue({ headers: { ...route.request().headers(), 'x-test-photo-storage': 'down' } }))
}

async function bucketUp(page: Page) {
  await page.unroute(`${API}/**`)
}

for (const design of designs) {
  test.describe(`Fotos en el bucket, ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('a prescription, a card photo and a medicine box are saved out of the database and seen as always', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      const request = page.context().request
      await vaccinePhotoViaApi(request, owner.token, owner.childId)
      const item = await apiPost(request, owner.token, `/accounts/${owner.accountId}/medicine-cabinet`, {
        name: 'Paracetamol infantil', strength: '', quantity: 1, unit: 'box', expires: { year: 2027, month: 6, day: null }, note: '', photoBase64: PNG_BASE64,
      })

      // The database keeps the reference, never the bytes (and the object has an opaque name).
      const [consultation] = await queryDb<{ photo_object: string; photo_size: number; photo_type: string; bytes: number }>(
        'SELECT photo_object, photo_size, photo_type, octet_length(photo) AS bytes FROM consultations WHERE id = $1', [owner.consultationId])
      expect(consultation.photo_object).toMatch(/^p\/[0-9a-f-]{36}$/)
      expect(consultation.photo_size).toBeGreaterThan(0)
      expect(consultation.photo_type).toBe('png')
      expect(consultation.bytes).toBe(0)
      const [card] = await queryDb<{ photo_object: string; bytes: number }>(
        'SELECT photo_object, octet_length(photo) AS bytes FROM vaccine_card_photos WHERE child_id = $1', [owner.childId])
      expect(card.photo_object).toMatch(/^p\//)
      expect(card.bytes).toBe(0)
      const [box] = await queryDb<{ photo_object: string; has_bytes: boolean }>(
        'SELECT photo_object, photo IS NOT NULL AS has_bytes FROM medicine_cabinet_items WHERE id = $1', [item.id])
      expect(box.photo_object).toMatch(/^p\//)
      expect(box.has_bytes).toBe(false)

      // The prescription opens in the viewer, with the image as it was sent.
      await page.goto(`/consultations/${owner.consultationId}`)
      if (!design.isWeb) await page.getByRole('button', { name: 'Datos de la consulta' }).click()
      await page.getByRole('button', { name: 'Ver receta completa' }).first().click()
      const viewer = page.getByRole('dialog', { name: 'Foto de la receta en tamaño completo' })
      await expect(viewer.getByRole('img')).toHaveAttribute('src', `data:image/png;base64,${PNG_BASE64}`)
      await expectNoA11yViolations(page, 'Visor de la receta')
      await viewer.getByRole('button', { name: 'Cerrar' }).click()

      // The card's photo too.
      await page.goto(`/children/${owner.childId}/cartilla`)
      await page.getByRole('main').getByRole('button', { name: /^Abrir/ }).click()
      await expect(page.getByRole('dialog', { name: 'Foto de la cartilla en tamaño completo' }).getByRole('img')).toBeVisible()
      await page.keyboard.press('Escape')

      // And the medicine's box.
      await page.goto(`/botiquin/${item.id}`)
      await expect(page.getByAltText('Foto de la caja')).toHaveAttribute('src', new RegExp(`^data:image/[a-z]+;base64,${PNG_BASE64.replace(/\+/g, '\\+')}$`))
    })

    test('with the bucket down a consultation is not saved, says so, and saves when it is back', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const body = {
        doctorName: 'Dra. Laura Cázares', consultDate: '2026-01-15', photoBase64: PNG_BASE64, notes: '', utcOffsetMinutes: 0,
        medications: [{ name: 'Amoxicilina', frequencyHours: 8, durationDays: 1, startTime: '08:00' }],
      }
      const count = async () => Number((await queryDb<{ n: string }>('SELECT count(*) AS n FROM consultations WHERE child_id = $1', [owner.childId]))[0].n)

      const refused = await request.post(`${API}/children/${owner.childId}/consultations`, { data: body, headers: { Authorization: `Bearer ${owner.token}`, ...DOWN } })
      expect(refused.status()).toBe(503)
      expect(await refused.json()).toMatchObject({ error: 'photo_storage_unavailable' })
      expect(await count()).toBe(0)

      const saved = await request.post(`${API}/children/${owner.childId}/consultations`, { data: body, headers: { Authorization: `Bearer ${owner.token}` } })
      expect(saved.status()).toBe(201)
      expect(await count()).toBe(1)
    })

    test('with the bucket down a card photo is not saved, a neutral notice says so, and it saves when it is back', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      await page.goto(`/children/${owner.childId}/cartilla`)
      const main = page.getByRole('main')
      const input = main.locator('input[type="file"]')
      const count = async () => Number((await queryDb<{ n: string }>('SELECT count(*) AS n FROM vaccine_card_photos WHERE child_id = $1', [owner.childId]))[0].n)

      await bucketDown(page)
      await input.setInputFiles({ name: 'cartilla.png', mimeType: 'image/png', buffer: photoBytes() })
      await expect(main.getByText('No se pudo guardar. Intenta de nuevo.')).toBeVisible()
      await expect(main.getByRole('button', { name: /^Abrir/ })).toHaveCount(0)
      expect(await count()).toBe(0)
      await expectNoA11yViolations(page, 'Cartilla con el aviso del almacén')

      await bucketUp(page)
      await input.setInputFiles({ name: 'cartilla.png', mimeType: 'image/png', buffer: photoBytes() })
      await expect(main.getByRole('button', { name: /^Abrir/ })).toBeVisible({ timeout: 60_000 })
      expect(await count()).toBe(1)
    })

    test('with the bucket down a medicine is not saved, the form keeps what was typed, and it saves when it is back', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      await page.goto('/botiquin/nuevo')

      await page.getByLabel('Nombre', { exact: true }).fill('Paracetamol infantil')
      await page.getByLabel('Cantidad').fill('2')
      await page.getByRole('button', { name: 'frascos' }).click()
      await page.getByLabel('Mes').selectOption('3')
      await page.getByLabel('Año').selectOption('2027')
      await page.getByTestId('cabinet-gallery').setInputFiles({ name: 'caja.png', mimeType: 'image/png', buffer: photoBytes() })
      // specs/113: a new photo opens its own screen; nothing is taken from this one.
      await page.getByRole('dialog', { name: 'Foto de la caja' }).getByRole('button', { name: 'Listo' }).click()

      await bucketDown(page)
      await page.getByRole('button', { name: 'Guardar en el botiquín' }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'No se pudo guardar. Intenta de nuevo.' })).toBeVisible()
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Paracetamol infantil')
      await expect(page.getByLabel('Cantidad')).toHaveValue('2')
      expect(Number((await queryDb<{ n: string }>('SELECT count(*) AS n FROM medicine_cabinet_items WHERE account_id = $1', [owner.accountId]))[0].n)).toBe(0)

      await bucketUp(page)
      await page.getByRole('button', { name: 'Guardar en el botiquín' }).click()
      await expect(page.getByRole('heading', { name: 'Paracetamol infantil', level: 1 })).toBeVisible()
      await expect(page.getByAltText('Foto de la caja')).toBeVisible()
    })

    test('a saved photo that cannot be fetched says so in its place and the rest of the consultation opens', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      await bucketDown(page)
      await page.goto(`/consultations/${owner.consultationId}`)
      if (!design.isWeb) await page.getByRole('button', { name: 'Datos de la consulta' }).click()
      await expect(page.getByText('No se pudo cargar la foto.')).toBeVisible()
      await expect(page.getByText('Amoxicilina').first()).toBeVisible()
      await expectNoA11yViolations(page, 'Consulta con la foto sin cargar')
    })
  })
}
