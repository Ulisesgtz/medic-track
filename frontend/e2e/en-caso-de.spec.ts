import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { acceptViaApi, apiPost, designs, expect, inviteViaApi, localToday, PNG_BASE64, secondPerson, seedChild, test } from './helpers'

// specs/095-medicamento-en-caso-de: a medication that is given only when needed. It has an indication and no schedule, so it has no
// calendar, no doses and no reminders; the family registers each time it was given, from the consultation or from the block of the
// child. It records what was registered and never says when the next one could be. The reading of the prescription (OCR) is not
// here: the E2E suite has no way to inject recognised text (the unit tests of `prescriptionText` and the form cover it).
// Requires the backend running locally.

function photo(): string {
  const filePath = path.join(os.tmpdir(), `receta-en-caso-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`)
  fs.writeFileSync(filePath, Buffer.from(PNG_BASE64, 'base64'))
  return filePath
}

/** A consultation of the child with a scheduled medication and an «en caso de» one, through the API. */
async function consultationViaApi(request: import('@playwright/test').APIRequestContext, token: string, childId: string) {
  const { day, offset } = localToday()
  const created = await apiPost(request, token, `/children/${childId}/consultations`, {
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
  return { id: created.id as string, motrinId: created.medications[1].id as string }
}

/**
 * A few minutes ago, cut to the minute (the dialog registers its own with minute precision, so a second would make the
 * order depend on the clock) and always a minute strictly before the one a dialog opened now would register, without
 * crossing local midnight (before it, the dose would be «yesterday» for the app). In the day's first minute there is no
 * such minute: it waits for the next one.
 */
async function recentInstant(minutesAgo: number): Promise<Date> {
  for (;;) {
    const now = new Date()
    const thisMinute = new Date(now)
    thisMinute.setSeconds(0, 0)
    const startOfDay = new Date(now)
    startOfDay.setHours(0, 0, 0, 0)
    const earlier = new Date(Math.max(thisMinute.getTime() - minutesAgo * 60_000, startOfDay.getTime()))
    if (earlier < thisMinute) return earlier
    await new Promise((resolve) => setTimeout(resolve, 61_000 - now.getSeconds() * 1000 - now.getMilliseconds()))
  }
}

const givenViaApi = async (request: import('@playwright/test').APIRequestContext, token: string, consultationId: string, medicationId: string, note: string | null = null) =>
  apiPost(request, token, `/consultations/${consultationId}/medications/${medicationId}/given`, {
    givenAt: (await recentInstant(2)).toISOString(),
    note,
    utcOffsetMinutes: localToday().offset,
  })

for (const design of designs) {
  test.describe(`Medicamento «en caso de» — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('se guarda junto a uno con horario sin calendario ni tomas, y se registra desde la consulta y desde el bloque del hijo', async ({ page }) => {
      const owner = await seedChild(page, { withConsultation: false })
      await page.goto(`/children/${owner.childId}/consultations/new`)
      await page.getByLabel('Doctor').fill('Dra. López')
      await page.getByLabel('Fecha', { exact: true }).fill(localToday().day)
      await page.getByLabel('Foto de la receta').setInputFiles(photo())
      await page.locator('#medications\\.0\\.name').fill('Amoxicilina')
      await page.locator('#medications\\.0\\.frequencyHours').fill('c/8 h')
      await page.locator('#medications\\.0\\.durationDays').fill('3 días')
      await page.locator('#medications\\.0\\.startTime').fill('08:00')
      await page.getByRole('button', { name: '+ Otro medicamento' }).click()
      await page.locator('#medications\\.1\\.name').fill('Motrin 5 ml')
      await page.getByRole('group', { name: 'Tipo de medicamento' }).nth(1).getByRole('button', { name: 'En caso de' }).click()
      await expect(page.locator('#medications\\.1\\.frequencyHours')).toHaveCount(0)
      await expect(page.locator('#medications\\.1\\.startTime')).toHaveCount(0)
      // Saving without the indication is refused with a sentence.
      await page.getByRole('button', { name: 'Guardar consulta' }).click()
      await expect(page.getByText('Escribe cuándo se da, como lo indicó el médico.')).toBeVisible()
      await page.locator('#medications\\.1\\.indication').fill('en caso de fiebre')
      await page.getByRole('button', { name: 'Guardar consulta' }).click()

      // The detail: the scheduled one keeps its calendar and doses; the as-needed one has none.
      await expect(page).toHaveURL(/\/consultations\/(?!new)/)
      const motrin = page.getByRole('article', { name: 'Motrin 5 ml' })
      await expect(motrin.getByText('En caso de', { exact: true }).first()).toBeVisible()
      await expect(motrin.getByText('en caso de fiebre')).toBeVisible()
      await expect(motrin.getByText('Aún no hay tomas registradas.')).toBeVisible()
      await expect(motrin.getByRole('button', { name: /toma de \d\d:\d\d$/i })).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Calendario del tratamiento' })).toBeVisible()
      await expect(page.getByRole('article', { name: 'Amoxicilina' }).getByRole('button', { name: /toma de \d\d:\d\d$/i }).first()).toBeVisible()
      const consultationUrl = page.url()

      // Register from the consultation (the hour starts with now).
      await motrin.getByRole('button', { name: 'Registrar toma', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: 'Registrar toma' })).toBeVisible()
      await dialog.getByRole('button', { name: 'Guardar' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(motrin.getByText(/^Última: hoy \d\d:\d\d · por Ana$/)).toBeVisible()

      // And from the block of the child, with a note.
      await page.goto(`/children/${owner.childId}`)
      const block = page.getByRole('region', { name: 'En caso de', exact: true })
      await expect(block.getByText('Motrin 5 ml')).toBeVisible()
      await expect(block.getByText('en caso de fiebre')).toBeVisible()
      await expect(block.getByText(/^Última: hoy \d\d:\d\d · por Ana$/)).toBeVisible()
      await block.getByRole('button', { name: 'Registrar toma: Motrin 5 ml' }).click()
      await page.getByRole('dialog').getByLabel(/Nota/).fill('con comida')
      await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)

      // Both are in the consultation's list, with the note; nothing says when the next one could be.
      await page.goto(consultationUrl)
      await expect(page.getByRole('article', { name: 'Motrin 5 ml' }).getByRole('region', { name: 'Tomas registradas (2)' })).toBeVisible()
      await expect(page.getByText('con comida')).toBeVisible()
      await expect(page.getByRole('article', { name: 'Motrin 5 ml' }).getByText(/próxima|siguiente toma|ya puedes|máximo|faltan/i)).toHaveCount(0)

      // The server has no scheduled dose for it.
      const response = await page.context().request.get(`http://localhost:8080/consultations/${consultationUrl.split('/').pop()}`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      })
      const detail = await response.json()
      const needed = detail.medications.find((m: { name: string }) => m.name === 'Motrin 5 ml')
      expect(needed.kind).toBe('as_needed')
      expect(needed.frequencyHours).toBeNull()
      expect(needed.asNeeded.count).toBe(2)
    })

    test('un Cuidador registra, pero no puede corregir la toma de otra persona; «Ya no se usa» cierra el medicamento', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const consultation = await consultationViaApi(request, owner.token, owner.childId)
      await givenViaApi(request, owner.token, consultation.id, consultation.motrinId)
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'caregiver'))

      await guest.page.goto(`/consultations/${consultation.id}`)
      const card = guest.page.getByRole('article', { name: 'Motrin 5 ml' })
      await expect(card.getByText(/^Última: hoy \d\d:\d\d · por Ana$/)).toBeVisible()
      // Somebody else's dose cannot be corrected; a Caregiver does not close the medication either.
      await expect(card.getByRole('button', { name: /^Corregir toma de/ })).toHaveCount(0)
      await expect(card.getByRole('button', { name: 'Ya no se usa' })).toHaveCount(0)

      // They register theirs: Ana registered one two minutes ago, so they are asked first.
      await card.getByRole('button', { name: 'Registrar toma', exact: true }).click()
      await guest.page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
      await expect(guest.page.getByRole('dialog').getByText(/^Ana registró una toma a las \d\d:\d\d\. ¿Registrar otra\?$/)).toBeVisible()
      await guest.page.getByRole('dialog').getByRole('button', { name: 'Registrar otra' }).click()
      await expect(card.getByText(/^Última: hoy \d\d:\d\d · por Luis$/)).toBeVisible()
      await expect(card.getByRole('button', { name: /^Corregir toma de/ })).toHaveCount(1)

      // The server says no to correcting the other person's dose.
      const detail = await (await request.get(`http://localhost:8080/consultations/${consultation.id}`, { headers: { Authorization: `Bearer ${owner.token}` } })).json()
      const anaDose = detail.medications[1].asNeeded.doses.find((d: { recordedByName: string }) => d.recordedByName === 'Ana')
      const refused = await guest.context.request.patch(`http://localhost:8080/consultations/${consultation.id}/medications/${consultation.motrinId}/given/${anaDose.id}`, {
        headers: { Authorization: `Bearer ${guest.token}` },
        data: { givenAt: (await recentInstant(1)).toISOString(), note: 'ajena' },
      })
      expect(refused.status()).toBe(403)
      await guest.context.close()

      // The owner closes it: «Ya no se usa», irreversible, and the registered doses stay.
      await page.goto(`/consultations/${consultation.id}`)
      const mine = page.getByRole('article', { name: 'Motrin 5 ml' })
      await mine.getByRole('button', { name: 'Ya no se usa' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Ya no se usa' }).click()
      await expect(mine.getByText(/^Ya no se usa desde el \d{1,2} [a-z]{3} · 2 tomas registradas$/)).toBeVisible()
      await expect(mine.getByRole('button', { name: 'Registrar toma', exact: true })).toHaveCount(0)

      // It leaves the block of the child (it is no longer in use).
      await page.goto(`/children/${owner.childId}`)
      await expect(page.getByRole('region', { name: 'En caso de', exact: true })).toHaveCount(0)
    })
  })
}
