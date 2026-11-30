import { test, expect, designs, seedChild, apiPost, PNG_BASE64 } from './helpers'

// specs/016: ending a treatment early. seedChild registers today a medication every 8 h for 3 days from 00:00 (nine
// doses, the last ones days ahead), so there is always something ahead to end whatever time the suite runs.

for (const design of designs) {
  test.describe(`Finalizar tratamiento — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    async function open(page: import('@playwright/test').Page, ids: { consultationId?: string }) {
      await page.goto(`/consultations/${ids.consultationId}`)
      await expect(page.getByRole('heading', { level: 3, name: 'Amoxicilina' })).toBeVisible()
    }

    test('cancelar no cambia nada; confirmar termina el tratamiento y cancela las tomas que faltaban', async ({ page }) => {
      const ids = await seedChild(page, { durationDays: 3 })
      await open(page, ids)
      await expect(page.getByText('0 de 9 tomas')).toBeVisible()

      // Cancel: nothing changes.
      await page.getByRole('button', { name: 'Finalizar tratamiento' }).click()
      const dialog = page.getByRole('dialog', { name: '¿Finalizar el tratamiento de Amoxicilina?' })
      await expect(dialog).toContainText('No se puede deshacer.')
      await dialog.getByRole('button', { name: 'Cancelar' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.getByText(/Terminado el/)).toHaveCount(0)

      // Confirm.
      await page.getByRole('button', { name: 'Finalizar tratamiento' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Finalizar tratamiento' }).click()

      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(page.getByText(/^Terminado el \d{1,2} \w{3} · \d+ de \d+ tomas?$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Finalizar tratamiento' })).toHaveCount(0)

      // It stays ended after a reload.
      await page.reload()
      await expect(page.getByText(/^Terminado el/).first()).toBeVisible()
    })

    test('las tomas que faltaban quedan canceladas y no se pueden marcar', async ({ page }) => {
      // One dose a day at 23:59: today's is still ahead when the suite runs (any time but the last minute of the day),
      // so ending the treatment cancels it.
      const { childId, token } = await seedChild(page, { withConsultation: false })
      const now = new Date()
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const created = await apiPost(page.context().request, token, `/children/${childId}/consultations`, {
        doctorName: 'Dra. Laura Cázares',
        consultDate: today,
        photoBase64: PNG_BASE64,
        notes: '',
        utcOffsetMinutes: -now.getTimezoneOffset() || 0,
        medications: [{ name: 'Amoxicilina', frequencyHours: 24, durationDays: 3, startTime: '23:59' }],
      })
      await open(page, { consultationId: created.id })
      await page.getByRole('button', { name: 'Finalizar tratamiento' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Finalizar tratamiento' }).click()
      await expect(page.getByText(/^Terminado el/).first()).toBeVisible()

      // specs/056: a canceled dose has no action — its hour struck through and «cancelada».
      await expect(page.getByRole('button', { name: /toma de 23:59$/i })).toHaveCount(0)
      await expect(page.getByText('cancelada', { exact: true }).first()).toBeVisible()
      await expect(page.getByText('23:59', { exact: true }).first()).toHaveClass(/line-through/)
    })

    test('una toma ya pasada de un tratamiento terminado se sigue pudiendo marcar', async ({ page }) => {
      const ids = await seedChild(page, { durationDays: 3 })
      await open(page, ids)
      await page.getByRole('button', { name: 'Finalizar tratamiento' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Finalizar tratamiento' }).click()
      await expect(page.getByText(/^Terminado el/).first()).toBeVisible()

      // 00:00 of the first day came before the end: it keeps its state and can be marked.
      const first = page.getByRole('button', { name: /toma de 00:00$/i })
      await expect(first).toBeEnabled()
      await first.click()
      await expect(first).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByText(/^Terminado el .* · 1 de \d+ tomas?$/)).toBeVisible()
    })
  })
}

test('el detalle del hijo ya no muestra el tratamiento terminado como activo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const ids = await seedChild(page, { durationDays: 3 })
  await page.goto(`/children/${ids.childId}`)
  await expect(page.getByText('Tratamiento activo').locator('..')).toContainText('Amoxicilina')

  await page.goto(`/consultations/${ids.consultationId}`)
  await page.getByRole('button', { name: 'Finalizar tratamiento' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar tratamiento' }).click()
  await expect(page.getByText(/^Terminado el/).first()).toBeVisible()

  await page.goto(`/children/${ids.childId}`)
  // specs/056: with nothing running the card isn't drawn.
  await expect(page.getByRole('main').getByRole('region', { name: 'Hoy' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tratamiento activo' })).toHaveCount(0)
})
