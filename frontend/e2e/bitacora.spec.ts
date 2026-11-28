import type { APIRequestContext, Page } from '@playwright/test'
import { acceptViaApi, apiPost, designs, expect, inviteViaApi, queryDb, secondPerson, seedChild, test } from './helpers'

// specs/082-bitacora-enfermedad: the log of temperature and symptoms during an illness, for a child and for the person themself, in
// both designs. It records what the family wrote and never qualifies it. Requires the backend running locally.

const API = 'http://localhost:8080'

/** An entry written through the API, an hour ago (so it is never in the future whatever the clock says). */
function body(over: Record<string, unknown> = {}) {
  return {
    recordedAt: new Date(Date.now() - 60 * 60_000).toISOString(),
    utcOffsetMinutes: -new Date().getTimezoneOffset() || 0,
    temperature: 38.5,
    measureSite: 'axillary',
    symptomCodes: [],
    note: 'dormía inquieto',
    consultationId: null,
    ...over,
  }
}

const entryViaApi = (request: APIRequestContext, token: string, path: string, over: Record<string, unknown> = {}) =>
  apiPost(request, token, `${path}/illness-log`, body(over))

const save = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true }).click()

for (const design of designs) {
  test.describe(`Bitácora de enfermedad — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('un Tutor anota desde el hijo, rechaza lo vacío y la hora futura, y lo ve en la lista y en el hijo', async ({ page }) => {
      const owner = await seedChild(page, { withConsultation: false })
      await page.goto(`/children/${owner.childId}`)
      const section = page.getByRole('region', { name: 'Bitácora', exact: true })
      await expect(section.getByText('Todavía no hay anotaciones.')).toBeVisible()
      await section.getByRole('link', { name: 'Anotar', exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora/nueva$`))
      await expect(page.getByRole('heading', { name: 'Anotar', level: 1 })).toBeVisible()

      // Nothing written: refused with a sentence, nothing sent.
      await save(page)
      await expect(page.getByText('Anota la temperatura, un síntoma o una nota.')).toBeVisible()
      // A temperature that is not a number with one decimal in 30–45.
      await page.getByLabel(/Temperatura/).fill('385')
      await save(page)
      await expect(page.getByText('Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.')).toBeVisible()

      await page.getByLabel(/Temperatura/).fill('38,5')
      await page.getByRole('button', { name: 'Oral' }).click()
      await page.getByRole('button', { name: 'Tos' }).click()
      await page.getByLabel(/Nota/).fill(' vomitó una vez ')
      await save(page)
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora$`))

      const list = page.getByRole('region', { name: 'Anotaciones', exact: true })
      await expect(list.getByText('38.5 °C')).toBeVisible()
      await expect(list.getByText('Oral', { exact: true })).toBeVisible()
      await expect(list.getByText('Tos')).toBeVisible()
      await expect(list.getByText('vomitó una vez')).toBeVisible()
      await expect(list.getByText('por Ana')).toBeVisible()
      await expect(page.getByText('Lo anotado es lo que la familia escribió y no sustituye la opinión de su médico.')).toBeVisible()

      // It is what the server saved, and it shows in the child's detail too.
      await page.goto(`/children/${owner.childId}`)
      await expect(page.getByRole('region', { name: 'Bitácora', exact: true }).getByText('vomitó una vez')).toBeVisible()

      // An hour in the future is refused by the server too, with a fixed code and without repeating what was written.
      const future = await page.context().request.post(`${API}/children/${owner.childId}/illness-log`, {
        headers: { Authorization: `Bearer ${owner.token}` },
        data: body({ recordedAt: new Date(Date.now() + 3 * 3600_000).toISOString(), note: 'zzfuturo' }),
      })
      expect(future.status()).toBe(400)
      const refused = await future.text()
      expect(refused).toContain('future')
      expect(refused).not.toContain('zzfuturo')
    })

    test('con el plan completo la gráfica dibuja lo anotado; con el gratuito la lista sigue y la gráfica pide el plan', async ({ page }) => {
      const paid = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      await entryViaApi(request, paid.token, `/children/${paid.childId}`, { temperature: 39.1 })
      await entryViaApi(request, paid.token, `/children/${paid.childId}`, { temperature: 37.8, recordedAt: new Date(Date.now() - 2 * 3600_000).toISOString() })
      await page.goto(`/children/${paid.childId}/bitacora`)
      const chart = page.getByRole('region', { name: 'Temperatura', exact: true })
      await expect(chart.getByRole('img', { name: /Gráfica de temperaturas anotadas/ })).toBeVisible()
      await expect(chart.getByText(/39\.1 °C/)).toBeVisible()
      await chart.getByRole('button', { name: 'Temperatura anterior' }).click()
      await expect(chart.getByText(/37\.8 °C/)).toBeVisible()
      await chart.getByRole('button', { name: '7 días' }).click()
      await expect(chart.getByRole('button', { name: '7 días' })).toHaveAttribute('aria-pressed', 'true')
    })

    test('en el plan gratuito la lista se ve completa y la gráfica abre el aviso del plan sin pedirla al servidor', async ({ page }) => {
      const free = await seedChild(page, { withConsultation: false, plan: 'free' })
      const request = page.context().request
      await entryViaApi(request, free.token, `/children/${free.childId}`)
      const asked: string[] = []
      page.on('request', (r) => {
        if (r.url().includes('/illness-log/chart')) asked.push(r.url())
      })
      await page.goto(`/children/${free.childId}/bitacora`)
      await expect(page.getByRole('region', { name: 'Anotaciones', exact: true }).getByText('dormía inquieto')).toBeVisible()
      const card = page.getByRole('region', { name: 'Temperatura', exact: true })
      await expect(card.getByText('Plan completo', { exact: true })).toBeVisible()
      await card.getByRole('button', { name: 'Ver la gráfica' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('link', { name: /Ver el plan completo/ })).toBeVisible()
      await dialog.getByRole('button', { name: 'Ahora no' }).click()
      expect(asked).toEqual([])

      // The server decides too: no points for the free plan.
      const refused = await request.get(`${API}/children/${free.childId}/illness-log/chart`, { headers: { Authorization: `Bearer ${free.token}` } })
      expect(refused.status()).toBe(422)
      expect(await refused.text()).not.toContain('38.5')
    })

    test('quien escribió corrige la anotación y queda «Corregida el … por …»; también la puede eliminar', async ({ page }) => {
      const owner = await seedChild(page, { withConsultation: false })
      await entryViaApi(page.context().request, owner.token, `/children/${owner.childId}`)
      await page.goto(`/children/${owner.childId}/bitacora`)
      await page.getByRole('link', { name: /Corregir la anotación de/ }).click()
      await expect(page.getByRole('heading', { name: 'Corregir anotación', level: 1 })).toBeVisible()
      await expect(page.getByLabel(/Nota/)).toHaveValue('dormía inquieto')
      await page.getByLabel(/Nota/).fill('durmió mejor')
      await save(page)
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora$`))
      const list = page.getByRole('region', { name: 'Anotaciones', exact: true })
      await expect(list.getByText('durmió mejor')).toBeVisible()
      await expect(list.getByText(/^Corregida el \d{1,2} [a-z]{3} por Ana$/)).toBeVisible()

      await page.getByRole('link', { name: /Corregir la anotación de/ }).click()
      await page.getByRole('button', { name: 'Eliminar anotación' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByText('Se eliminará esta anotación. No se puede deshacer.')).toBeVisible()
      await dialog.getByRole('button', { name: 'Eliminar', exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora$`))
      await expect(page.getByText('Todavía no hay anotaciones.')).toBeVisible()
    })

    test('dos personas corrigen a la vez: la segunda ve el aviso sin perder lo escrito y puede ver la versión nueva', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const entry = await entryViaApi(request, owner.token, `/children/${owner.childId}`)
      const tutor = await secondPerson(browser, design)
      await acceptViaApi(tutor.context.request, tutor.token, await inviteViaApi(request, owner.token, tutor.email, 'tutor'))

      const edit = `/children/${owner.childId}/bitacora/${entry.id}/editar`
      await page.goto(edit)
      await tutor.page.goto(edit)
      // The Tutor can do everything in the child's log, so the same entry opens for both.
      await expect(tutor.page.getByLabel(/Nota/)).toHaveValue('dormía inquieto')
      await expect(page.getByLabel(/Nota/)).toHaveValue('dormía inquieto')
      await tutor.page.getByLabel(/Nota/).fill('versión de Luis')
      await save(tutor.page)
      await expect(tutor.page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora$`))

      await page.getByLabel(/Nota/).fill('versión de Ana')
      await save(page)
      await expect(page.getByText('Otra persona cambió esta anotación.')).toBeVisible()
      await expect(page.getByLabel(/Nota/)).toHaveValue('versión de Ana')
      await page.getByRole('button', { name: 'Ver la versión nueva' }).click()
      await expect(page.getByRole('region', { name: 'Versión nueva' }).getByText('versión de Luis')).toBeVisible()
      await expect(page.getByLabel(/Nota/)).toHaveValue('versión de Ana')

      // Saving now is made on top of the new version.
      await save(page)
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/bitacora$`))
      await expect(page.getByRole('region', { name: 'Anotaciones', exact: true }).getByText('versión de Ana')).toBeVisible()
      await tutor.context.close()
    })

    test('un Cuidador anota y ve todo, pero no corrige ni borra lo que escribió otra persona', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const entry = await entryViaApi(request, owner.token, `/children/${owner.childId}`)
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'caregiver'))

      await guest.page.goto(`/children/${owner.childId}/bitacora`)
      const list = guest.page.getByRole('region', { name: 'Anotaciones', exact: true })
      await expect(list.getByText('dormía inquieto')).toBeVisible()
      await expect(list.getByText('por Ana')).toBeVisible()
      await expect(guest.page.getByRole('link', { name: /Corregir la anotación de/ })).toHaveCount(0)
      await expect(guest.page.getByRole('link', { name: '+ Anotar' }).or(guest.page.getByRole('link', { name: 'Anotar', exact: true })).first()).toBeVisible()

      await guest.page.goto(`/children/${owner.childId}/bitacora/${entry.id}/editar`)
      await expect(guest.page.getByText('Esta anotación solo la puede corregir quien la escribió.')).toBeVisible()
      const headers = { Authorization: `Bearer ${guest.token}` }
      const put = await guest.context.request.put(`${API}/children/${owner.childId}/illness-log/${entry.id}`, { headers, data: { ...body(), note: 'ajena', expectedVersion: 1 } })
      expect(put.status()).toBe(403)
      const del = await guest.context.request.delete(`${API}/children/${owner.childId}/illness-log/${entry.id}`, { headers, data: { expectedVersion: 1 } })
      expect(del.status()).toBe(403)

      // What the Caregiver writes themself, they can correct.
      const own = await entryViaApi(guest.context.request, guest.token, `/children/${owner.childId}`, { note: 'la de Luis' })
      expect(own.canEdit).toBe(true)
      await guest.context.close()
    })

    test('la bitácora del titular es suya: no aparece en el hijo ni la ve su familia', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const marker = `zzprivada${Date.now()}`
      await entryViaApi(request, owner.token, `/accounts/${owner.accountId}`, { note: marker })

      // Hers, at /yo/bitacora.
      await page.goto('/yo/bitacora')
      await expect(page.getByRole('region', { name: 'Anotaciones', exact: true }).getByText(marker)).toBeVisible()

      // Not in the child's log, neither in the screen nor in the API.
      await page.goto(`/children/${owner.childId}/bitacora`)
      await expect(page.getByText('Todavía no hay anotaciones.')).toBeVisible()
      await expect(page.getByText(marker)).toHaveCount(0)
      const child = await request.get(`${API}/children/${owner.childId}/illness-log`, { headers: { Authorization: `Bearer ${owner.token}` } })
      expect((await child.json()).entries).toHaveLength(0)

      // Nor does a person of her family reach it.
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'tutor'))
      const refused = await guest.context.request.get(`${API}/accounts/${owner.accountId}/illness-log`, { headers: { Authorization: `Bearer ${guest.token}` } })
      expect([403, 404]).toContain(refused.status())
      expect(await refused.text()).not.toContain(marker)
      await guest.context.close()
    })

    test('el PDF trae la bitácora si se pide y nada de lo anotado llega a error_logs', async ({ page }) => {
      const owner = await seedChild(page)
      const request = page.context().request
      const marker = `Zorbacilina${Date.now()}`
      await entryViaApi(request, owner.token, `/children/${owner.childId}`, { note: marker })
      // Refused entries with the text around: an empty one and a future one.
      for (const bad of [{ temperature: null, note: '', symptomCodes: [] }, { recordedAt: new Date(Date.now() + 5 * 3600_000).toISOString(), note: marker }]) {
        const res = await request.post(`${API}/children/${owner.childId}/illness-log`, { headers: { Authorization: `Bearer ${owner.token}` }, data: body(bad) })
        expect(res.status()).toBe(400)
      }

      await page.goto(`/children/${owner.childId}/historial`)
      await page.getByRole('button', { name: 'Exportar a PDF' }).click()
      const dialog = page.getByRole('dialog', { name: 'Exportar a PDF' })
      const toggle = dialog.getByRole('switch', { name: 'Incluir la bitácora' })
      await expect(toggle).toBeVisible()
      if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
      await expect(toggle).toHaveAttribute('aria-checked', 'true')

      const asked = page.waitForRequest((r) => r.url().endsWith(`/children/${owner.childId}/export`) && r.method() === 'POST')
      const answered = page.waitForResponse((r) => r.url().endsWith(`/children/${owner.childId}/export`) && r.request().method() === 'POST')
      await dialog.getByRole('button', { name: 'Generar PDF' }).click()
      expect((await asked).postDataJSON().sections.illnessLog).toBe(true)
      const document = await (await answered).json()
      expect(document.illnessLog[0].note).toBe(marker)
      await expect(dialog.getByText('Tu PDF está listo')).toBeVisible({ timeout: 60_000 })

      const rows = await queryDb<{ n: string }>('SELECT count(*) AS n FROM error_logs WHERE message ILIKE $1 OR endpoint ILIKE $1', ['%Zorbacilina%'])
      expect(Number(rows[0].n)).toBe(0)
    })
  })
}
