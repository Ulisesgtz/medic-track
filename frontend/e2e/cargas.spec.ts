import type { Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { loadingReport, slowApi, watchLoading } from './cargasHelpers'
import { apiPost, designs, expect, localToday, PNG_BASE64, routineViaApi, seedChild, test } from './helpers'

// specs/110-esqueletos-de-carga (US1): a child's detail loads with one skeleton that gives way from top to bottom, without moving
// what is already shown. The API is slowed down on purpose (cargasHelpers) and every frame is measured. Chromium only: the only
// browser with `layout-shift`. Requires the backend running locally (scripts/e2e-local.sh).

test.skip(({ browserName }) => browserName !== 'chromium', 'layout-shift is measured only in Chromium')

/** A child with a bit of everything: a consultation (with an «en caso de»), an appointment, a supplement, an activity, 3 documents. */
async function fullChild(page: Page) {
  const owner = await seedChild(page, { withConsultation: false })
  const request = page.context().request
  const base = `/children/${owner.childId}`
  const { day, offset } = localToday()
  await apiPost(request, owner.token, `${base}/consultations`, {
    doctorName: 'Dra. Laura Cázares',
    consultDate: day,
    photoBase64: PNG_BASE64,
    notes: 'Fiebre y tos',
    utcOffsetMinutes: offset,
    medications: [
      { name: 'Amoxicilina', frequencyHours: 8, durationDays: 3, startTime: '00:00' },
      { name: 'Motrin 5 ml', kind: 'as_needed', indication: 'en caso de fiebre' },
    ],
  })
  await apiPost(request, owner.token, `${base}/appointments`, {
    startsAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    utcOffsetMinutes: offset,
    note: '',
    notices: [],
  })
  await routineViaApi(request, owner.token, owner.childId, { name: 'Vitamina D' })
  await routineViaApi(request, owner.token, owner.childId, {
    kind: 'activity',
    activityType: 'habits',
    name: 'Tomar agua',
    period: 'window',
    times: [],
    windowStart: '08:00',
    windowEnd: '20:00',
    intervalMinutes: 180,
  })
  for (const title of ['Biometría hemática', 'Radiografía', 'Alta del hospital'])
    await apiPost(request, owner.token, `${base}/documents`, {
      title,
      type: 'other',
      studyDate: day,
      uploads: [],
      links: [{ url: 'https://imagenes.hospital.example/estudio' }],
    })
  return owner
}

const emptyChild = (page: Page) => seedChild(page, { withConsultation: false })

/** Waits until nothing else is being asked for and the screen says it is done. */
async function loaded(page: Page) {
  await expect(page.getByRole('main').getByRole('region', { name: 'Ficha', exact: true })).toBeVisible({ timeout: 20_000 })
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0)
}

/** The biggest space between two consecutive blocks of the column that holds «Consultas» (and of the one around it). */
async function biggestGap(page: Page) {
  return page.evaluate(() => {
    const boxes = (el: Element): Element[] =>
      [...el.children].flatMap((c) => (getComputedStyle(c).display === 'contents' ? boxes(c) : c.getClientRects().length ? [c] : []))
    let column = document.getElementById('consultas')!.parentElement!
    while (getComputedStyle(column).display === 'contents') column = column.parentElement!
    const rects = boxes(column)
      // The announcement is out of the flow.
      .filter((el) => getComputedStyle(el).position !== 'absolute')
      .map((el) => el.getBoundingClientRect())
    return Math.max(0, ...rects.slice(1).map((r, i) => r.top - rects[i].bottom))
  })
}

for (const design of designs) {
  test.describe(`Cargas de la ficha, ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    for (const [name, seed] of [
      ['lleno', fullChild],
      ['vacío', emptyChild],
    ] as const) {
      test(`niño ${name}: nada de lo mostrado se mueve, un solo aviso y desplazamiento de 0.1 o menos`, async ({ page }) => {
        const { childId } = await seed(page)
        await slowApi(page)
        await watchLoading(page)
        await page.goto(`/children/${childId}`)
        await loaded(page)

        const report = await loadingReport(page)
        console.log(`MEDIDA ${design.name} ${name}: shift=${report.shift.toFixed(3)} movidos=${report.moved.length} avisos=${report.maxNotices} textos=${report.maxVisibleTexts}`)
        if (report.shift > 0.1) console.log(JSON.stringify(report.shifts.filter((s) => s.value > 0.01)))
        if (report.visibleTexts.length) console.log(`TEXTOS ${report.visibleTexts.join(' | ')}`)
        expect.soft(report.moved, 'sections that moved').toEqual([])
        expect.soft(report.maxNotices, 'loading announcements at once').toBeLessThanOrEqual(1)
        expect.soft(report.maxVisibleTexts, '«Cargando…» in sight').toBe(0)
        expect.soft(report.shift, 'layout shift').toBeLessThanOrEqual(0.1)
        await expect.soft(page.locator('main [data-reveal="content"]').first()).toBeAttached()
        // No section without anything to say leaves a hole: the column's own gap (20 / 24 px) and the 8 px above «Lo demás».
        if (name === 'vacío') expect.soft(await biggestGap(page), 'space between blocks').toBeLessThanOrEqual(design.isWeb ? 24 : 28)
      })
    }

    test('con «Documentos» sin responder, lo demás aparece y conserva su forma; «Hoy» se marca en cuanto aparece', async ({ page }) => {
      const { childId } = await fullChild(page)
      const slow = await slowApi(page, { hold: /\/documents$/ })
      await page.goto(`/children/${childId}`)
      const main = page.getByRole('main')

      const mark = main.getByRole('region', { name: 'Hoy' }).getByRole('button', { name: 'Marcar Amoxicilina de las 00:00' })
      await mark.click()
      await expect(mark).toHaveAttribute('aria-pressed', 'true')

      await expect(main.getByRole('region', { name: 'Ficha', exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(main.getByRole('region', { name: 'Consultas' })).toBeVisible()
      await expect(main.locator('[data-slot="documentos"][data-reveal="skeleton"]')).toBeVisible()
      await expect(main.getByRole('region', { name: 'Documentos' })).toHaveCount(0)

      slow.release()
      await expect(main.getByRole('region', { name: 'Documentos' })).toBeVisible()
      await expect(main.locator('[data-reveal="skeleton"]')).toHaveCount(0)
    })

    test('con la bitácora en error, las demás secciones salen completas', async ({ page }) => {
      const { childId } = await fullChild(page)
      await slowApi(page)
      await page.route(/:8080\/children\/[^/]+\/illness-log/, (route) => route.fulfill({ status: 500, json: { message: 'no' } }))
      await page.goto(`/children/${childId}`)
      await loaded(page)
      const main = page.getByRole('main')
      for (const region of ['Hoy', 'Consultas', 'Suplementos', 'Actividades', 'Documentos', 'Cartilla de vacunación', 'Crecimiento'])
        await expect(main.getByRole('region', { name: region })).toBeVisible()
      await expect(main.locator('[data-reveal="skeleton"]')).toHaveCount(0)
    })

    test('tocar «Documentos» en el índice mientras carga lleva a su lugar y se ajusta al aparecer', async ({ page }) => {
      const { childId } = await fullChild(page)
      const slow = await slowApi(page, { hold: /\/documents$/ })
      await page.goto(`/children/${childId}`)
      const main = page.getByRole('main')
      const shape = main.locator('[data-slot="documentos"][data-reveal="skeleton"]')

      await main.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Documentos' }).click()
      await expect(shape).toBeInViewport()
      slow.release()
      await expect(main.getByRole('region', { name: 'Documentos' }).getByRole('heading', { name: 'Documentos' })).toBeInViewport()
    })

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`accesibilidad mientras carga (${colorScheme === 'dark' ? 'oscuro' : 'claro'})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme })
        const { childId } = await emptyChild(page)
        const slow = await slowApi(page, { hold: /^\/(children|family|catalog)\// })
        await page.goto(`/children/${childId}`)
        const main = page.getByRole('main')
        await expect(main.getByRole('heading', { level: 1, name: 'Mateo' })).toBeVisible()
        await expect(main.getByRole('status').filter({ hasText: 'Cargando la ficha' })).toHaveCount(1)
        await expect(main.locator('[data-reveal="skeleton"]').first()).toBeVisible()
        await expectNoA11yViolations(page, `cargando, ${design.name} ${colorScheme}`)
        slow.release()
        await loaded(page)
      })
    }
  })
}
