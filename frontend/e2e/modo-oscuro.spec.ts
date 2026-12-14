import type { Locator, Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import {
  allowClerkOn,
  apiPost,
  childDeviceLinkViaApi,
  childLinkUrl,
  designs,
  expect,
  PNG_BASE64,
  seedAccount,
  seedChild,
  test,
} from './helpers'
import { actionToken, reminder, registerDevice, tapReminder, treatment } from './tomaHelpers'

// Spec 107 (US1): with the device in dark, every screen is dark from the first frame, with no contrast violations (axe), and it
// follows the device live. Both designs, 390 and 1280 px.

const BODY_DARK = 'rgb(1, 27, 32)' // canvas #011b20

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Goes to the screen, waits for content the screen loads on its own (axe never reads a skeleton) and runs axe. */
async function check(page: Page, path: string, label: string, ready: (page: Page) => Locator | Promise<Locator>) {
  await page.goto(path)
  await expect(await ready(page)).toBeVisible()
  await expectNoA11yViolations(page, label)
}

for (const design of designs) {
  test.describe(`Modo oscuro, ${design.name}`, () => {
    test.use({ viewport: design.viewport, colorScheme: 'dark' })

    test('the main screens have no contrast violations in dark', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const now = new Date()
      // Two days: «Inicio» is today's label and «Fin» tomorrow's, both on the calendar.
      const created = await apiPost(page.context().request, owner.token, `/children/${owner.childId}/consultations`, {
        doctorName: 'Dra. Laura Cázares',
        consultDate: localDate(now),
        photoBase64: PNG_BASE64,
        notes: 'Fiebre y tos',
        utcOffsetMinutes: -now.getTimezoneOffset() || 0,
        medications: [
          { name: 'Amoxicilina', frequencyHours: 8, durationDays: 2, startTime: '00:00' },
          { name: 'Paracetamol', frequencyHours: 8, durationDays: 1, startTime: '00:00' },
        ],
      })
      await apiPost(page.context().request, owner.token, `/children/${owner.childId}/growth-measurements`, {
        measuredOn: '2022-03-14',
        weightKg: 9.6,
        heightCm: 75,
        note: '',
      })

      await check(page, '/home', 'inicio (oscuro)', (p) => p.getByRole('main').getByRole('button', { name: /^Marcar .* de Mateo$/ }).first())
      await check(page, `/children/${owner.childId}`, 'detalle del hijo (oscuro)', async (p) => {
        // The consultations list and the overview are two queries: wait for both (the active treatment comes from the overview).
        await expect(p.getByText('Dra. Laura Cázares').first()).toBeVisible()
        return p.getByRole('region', { name: 'Tratamiento activo' })
      })
      await check(page, `/children/${owner.childId}/consultations/new`, 'nueva consulta (oscuro)', (p) => p.locator('form').first())

      await page.goto(`/consultations/${created.id}`)
      await expect(page.getByRole('region', { name: 'Calendario del tratamiento' })).toBeVisible()
      await expect(page.getByText('Inicio', { exact: true }).first()).toBeVisible()
      await expectNoA11yViolations(page, 'calendario con el día elegido y etiquetas (oscuro)')

      await page.goto(`/children/${owner.childId}/crecimiento`)
      await expect(page.getByRole('region', { name: 'Gráfica de crecimiento' })).toBeVisible()
      await expectNoA11yViolations(page, 'crecimiento (oscuro)')

      // A dose marked: the chip turns «tomada» and the home is checked again. Last, so the other screens show the untouched day.
      await page.goto('/home')
      const main = page.getByRole('main')
      const mark = main.getByRole('button', { name: /^Marcar .* de Mateo$/ }).first()
      const name = await mark.getAttribute('aria-label')
      await mark.click()
      await expect(main.getByRole('button', { name: name!, pressed: true })).toBeVisible()
      // The marked chip's accessible name («Marcar …») does not contain its visible «✓ hora» (axe label-content-name-mismatch): a
      // finding of the chip itself, the same in light, not of the theme (BACKLOG, «Etiqueta de la pastilla de toma marcada»). Only
      // that rule is off, so color-contrast still reads the marked chip.
      await expectNoA11yViolations(page, 'inicio con una toma marcada (oscuro)', { disableRules: ['label-content-name-mismatch'] })
    })

    test('the «Antes de empezar» dialog has no contrast violations in dark', async ({ page }) => {
      await allowClerkOn(page)
      await seedAccount(page, [{ firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14' }], { acknowledgeDisclaimer: false })
      await page.goto('/home')
      await expect(page.getByRole('dialog')).toBeVisible()
      await expectNoA11yViolations(page, 'aviso Antes de empezar (oscuro)')
      if (process.env.DARK_SHOTS) await page.screenshot({ path: `${process.env.DARK_SHOTS}/aviso-${design.viewport.width}.png` })
    })

    test('the first frame is already dark: data-theme is set before anything paints', async ({ page }) => {
      await page.goto('/login', { waitUntil: 'domcontentloaded' })
      // `theme-boot.js` runs in the head, so at domcontentloaded the attribute is there, before React mounts.
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
      await expect(page.locator('body')).toHaveCSS('background-color', BODY_DARK)
    })

    test('the app follows the device live, with no reload and without losing what is typed', async ({ page }) => {
      await page.goto('/login')
      const field = page.locator('input').first()
      await expect(field).toBeVisible()
      await field.fill('texto escrito')
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

      await page.emulateMedia({ colorScheme: 'light' })
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(248, 254, 255)')
      await expect(field).toHaveValue('texto escrito')

      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expect(field).toHaveValue('texto escrito')
    })
  })
}

// US2: the person picks the theme of this device in «Mi cuenta». The device is in light here, so a dark screen is the choice.
for (const design of designs) {
  test.describe(`Elegir el tema, ${design.name}`, () => {
    test.use({ viewport: design.viewport, colorScheme: 'light' })
    const html = (page: Page) => page.locator('html')

    test('choosing «Oscuro» applies at once, survives a reload from the first frame, and «Como el ...» goes back to the device', async ({ page }) => {
      await allowClerkOn(page)
      await seedChild(page, { withConsultation: false })
      await page.goto('/cuenta')
      const group = page.getByRole('radiogroup', { name: 'Tema' })
      await expect(group).toBeVisible()
      await expect(html(page)).toHaveAttribute('data-theme', 'light')

      await group.getByRole('radio', { name: 'Oscuro' }).click()
      await expect(html(page)).toHaveAttribute('data-theme', 'dark')
      await expect(group.getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true')
      await expect(page).toHaveURL(/\/cuenta$/)

      await page.reload({ waitUntil: 'domcontentloaded' })
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
      await expect(page.locator('body')).toHaveCSS('background-color', BODY_DARK)
      await expect(page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true')

      await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: /^Como el / }).click()
      await expect(html(page)).toHaveAttribute('data-theme', 'light')
      expect(await page.evaluate(() => localStorage.getItem('peditrack.theme'))).toBeNull()
      // Colors ease for 200 ms when the theme changes (transition-colors): axe must not read a half-way color.
      await page.waitForTimeout(500)
      await expectNoA11yViolations(page, 'cuenta con la tarjeta Apariencia (claro)')
    })

    test('a choice made in one page reaches the other page of the same context', async ({ page }) => {
      await allowClerkOn(page)
      await seedChild(page, { withConsultation: false })
      await page.goto('/cuenta')
      await expect(page.getByRole('radiogroup', { name: 'Tema' })).toBeVisible()
      const other = await page.context().newPage()
      await other.goto('/cuenta')
      await expect(other.getByRole('radiogroup', { name: 'Tema' })).toBeVisible()
      await expect(other.locator('html')).toHaveAttribute('data-theme', 'light')

      await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Oscuro' }).click()
      await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expect(other.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true')
      await other.close()
    })

    test('the card has no contrast violations in dark either', async ({ page }) => {
      await allowClerkOn(page)
      await seedChild(page, { withConsultation: false })
      await page.goto('/cuenta')
      await page.getByRole('radiogroup', { name: 'Tema' }).getByRole('radio', { name: 'Oscuro' }).click()
      await page.waitForTimeout(500)
      await expectNoA11yViolations(page, 'cuenta con la tarjeta Apariencia (oscuro)')
    })
  })
}

// US3: the pieces outside the main screen — sign-in and sign-up, the child's own view, «Tomada», the first-use guide and the doctor's
// link — are dark too, and what is printed stays on white paper. Each flow reuses the set-up of its own spec.
const SHOTS = process.env.DARK_SHOTS
const shot = async (page: Page, name: string, width: number) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true })
}

for (const design of designs) {
  test.describe(`Modo oscuro, el resto de las pantallas, ${design.name}`, () => {
    test.use({ viewport: design.viewport, colorScheme: 'dark' })
    const width = design.viewport.width

    test('sign-in and sign-up have no contrast violations in dark', async ({ page }) => {
      await page.goto('/login')
      await expect(page.getByRole('button', { name: /Entrar|Iniciar sesión/ }).first()).toBeVisible()
      await expectNoA11yViolations(page, 'login (oscuro)')
      await page.goto('/signup')
      await expect(page.getByRole('button', { name: 'Crear cuenta' }).first()).toBeVisible()
      await expectNoA11yViolations(page, 'signup (oscuro)')
    })

    test('the child’s own view (/hijo) has no contrast violations in dark', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      const link = await childDeviceLinkViaApi(page.context().request, owner.token, owner.childId)
      const phone = await browser.newContext({ viewport: design.viewport, colorScheme: 'dark' })
      const child = await phone.newPage()
      await child.goto(childLinkUrl(link))
      await expect(child.getByRole('region', { name: 'Tus tomas de hoy' })).toBeVisible()
      await expectNoA11yViolations(child, 'vista del hijo (oscuro)')
      await shot(child, 'hijo-vista', width)
      await phone.close()
    })

    test('«Tomada» from a dose notice (/toma) has no contrast violations in dark', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const device = await registerDevice(request, owner.token, owner.accountId)
      const { consultationId, due } = await treatment(request, owner.token, owner.childId)
      const token = actionToken(due.id, device, new Date(Date.now() + 3_600_000))
      await tapReminder(page, reminder(consultationId, due.id, due.scheduledAt, token))
      await expect(page.getByRole('heading', { name: 'Toma programada' })).toBeVisible()
      await expectNoA11yViolations(page, 'toma pendiente (oscuro)')
      await shot(page, 'toma', width)
      await page.getByRole('button', { name: 'Tomada' }).click()
      await expect(page.getByText(/^Marcada a las \d\d:\d\d$/)).toBeVisible()
      await expectNoA11yViolations(page, 'toma marcada (oscuro)')
    })

    test('the first-use guide and its «Antes de empezar» window have no contrast violations in dark', async ({ page }) => {
      await allowClerkOn(page)
      await seedAccount(page, [{ firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14' }], { acknowledgeDisclaimer: false })
      await page.goto('/home')
      const notice = page.getByRole('dialog', { name: 'Antes de empezar' })
      await expect(notice).toBeVisible()
      await notice.getByRole('button', { name: 'Entendido' }).click()
      await expect(notice).toHaveCount(0)
      const guide = page.getByRole('region', { name: 'Primeros pasos' })
      await expect(guide).toBeVisible()
      await expectNoA11yViolations(page, 'primer uso (oscuro)')
      await shot(page, 'primer-uso', width)
    })

    test('the doctor’s link (/medico) has no contrast violations in dark, and printed it is dark text on white', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      const created = await apiPost(page.context().request, owner.token, `/children/${owner.childId}/doctor-links`, {
        sections: ['consultations', 'record', 'vaccinations', 'growth'],
        validity: '7d',
        note: null,
      })
      const doctor = await browser.newContext({ viewport: design.viewport, colorScheme: 'dark' })
      const view = await doctor.newPage()
      await view.goto(`/medico#${created.token}`)
      // The seeded child's heading AND a report section: the state cards also have an h1, and axe never reads a skeleton.
      await expect(view.getByRole('heading', { name: 'Mateo Morales', level: 1 })).toBeVisible()
      await expect(view.getByRole('heading', { level: 2 }).first()).toBeVisible()
      await expect(view.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expectNoA11yViolations(view, 'vista del médico (oscuro)')
      await shot(view, 'medico', width)

      // Paper: `@media screen` holds the dark values, so on print the light ones apply, whatever the device says (FR-009).
      await view.emulateMedia({ media: 'print', colorScheme: 'dark' })
      // The page is the light canvas (#f8feff) or white (`print:bg-white`): never a dark background.
      const paper = await view.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number)
        return Math.min(r, g, b)
      })
      expect(paper, 'the printed page is light').toBeGreaterThan(240)
      const text = await view.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.querySelector('h1') ?? document.body).color.match(/\d+/g)!.map(Number)
        return (r + g + b) / 3
      })
      expect(text, 'the printed heading is dark').toBeLessThan(110)
      await shot(view, 'medico-print', width)
      await doctor.close()
    })
  })
}

