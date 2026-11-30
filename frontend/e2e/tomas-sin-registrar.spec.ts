import type { Page } from '@playwright/test'
import { test, expect, designs, seedAccount, apiPost, PNG_BASE64 } from './helpers'

// specs/013: a dose turns "sin registrar" when the next dose of its medication comes and nobody marked it.
// To be independent of the time the suite runs, the browser runs in a time zone where it is always about noon: a
// medication every 8 h from 00:00 then has today 00:00 "sin registrar" (08:00 came), 08:00 "por marcar" and 16:00
// still to come. The consultation is registered for that same local day and offset.

const LOCAL_HOUR = 12
const utcHour = new Date().getUTCHours()
const offsetHours = LOCAL_HOUR - utcHour // always within -11..+12, a real UTC offset
// IANA "Etc/GMT" zones use the inverted sign: Etc/GMT-5 is UTC+5.
const timezoneId = offsetHours === 0 ? 'UTC' : `Etc/GMT${offsetHours > 0 ? '-' : '+'}${Math.abs(offsetHours)}`
const localToday = new Date(Date.now() + offsetHours * 3_600_000).toISOString().slice(0, 10)

async function seedNoonConsultation(page: Page) {
  const { account, token } = await seedAccount(page, [{ firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14' }])
  const childId: string = account.children[0].id
  const created = await apiPost(page.context().request, token, `/children/${childId}/consultations`, {
    doctorName: 'Dra. Laura Cázares',
    consultDate: localToday,
    photoBase64: PNG_BASE64,
    utcOffsetMinutes: offsetHours * 60,
    medications: [{ name: 'Amoxicilina', frequencyHours: 8, durationDays: 1, startTime: '00:00' }],
  })
  return { childId, consultationId: created.id as string }
}

for (const design of designs) {
  test.describe(`Tomas sin registrar — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport, timezoneId })

    test('el detalle muestra la toma sin registrar aparte, y se puede marcar y desmarcar', async ({ page }) => {
      const { consultationId } = await seedNoonConsultation(page)
      await page.goto(`/consultations/${consultationId}`)

      const old = page.getByRole('button', { name: /toma de 00:00$/i })
      // specs/056: each dose is a row — «sin registrar» dashed (never amber), «por marcar» amber, and the toggle «Marcar».
      await expect(old).toHaveAccessibleDescription('Sin registrar')
      await expect(old).toHaveText('Marcar')
      const rows = page.getByRole('listitem')
      await expect(rows.filter({ has: old }).getByText('sin registrar', { exact: true })).toHaveClass(/border-dashed/)
      await expect(rows.filter({ has: page.getByRole('button', { name: /toma de 08:00$/i }) }).getByText('por marcar', { exact: true })).toHaveClass(/bg-pending-soft/)
      await expect(rows.filter({ has: page.getByRole('button', { name: /toma de 16:00$/i }) }).getByText('por marcar', { exact: true })).toHaveCount(0)

      // specs/014: the dose "sin registrar" is told apart in the progress and does not count.
      await expect(page.getByText('0 de 3 tomas · 1 sin registrar')).toBeVisible()
      await expect(page.getByRole('progressbar', { name: 'Progreso de las tomas' })).toHaveAttribute('aria-valuenow', '0')

      await old.click()
      await expect(page.getByText('1 de 3 tomas', { exact: true })).toBeVisible()
      await expect(old).toHaveAttribute('aria-pressed', 'true')
      await expect(old).toHaveText(/^✓ \d\d:\d\d · por /)

      await old.click()
      await expect(old).toHaveAttribute('aria-pressed', 'false')
      await expect(old).toHaveAccessibleDescription('Sin registrar')
    })

    test('el resumen del día cuenta las sin registrar aparte', async ({ page }) => {
      const { childId } = await seedNoonConsultation(page)
      await page.goto(`/children/${childId}`)

      // specs/056: «Hoy» counts the unregistered dose apart (dashed, never amber) and it can still be marked from there.
      const today = page.getByRole('main').getByRole('region', { name: 'Hoy' })
      await expect(today.getByText('1 sin registrar')).toBeVisible()
      const old = today.getByRole('button', { name: 'Marcar Amoxicilina de las 00:00' })
      await expect(old).toHaveAttribute('aria-pressed', 'false')
      await old.click()
      await expect(old).toHaveAttribute('aria-pressed', 'true')
      await expect(today.getByText('1 sin registrar')).toHaveCount(0)
    })
  })
}
