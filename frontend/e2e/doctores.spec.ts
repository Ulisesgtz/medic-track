import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import type { Page } from '@playwright/test'
import { acceptViaApi, allowClerkOn, apiPost, appointmentViaApi, designs, expect, inviteViaApi, localDayAfter, localToday, pickTime, secondPerson, seedChild, test } from './helpers'

// specs/099-directorio-doctores: the family's directory of doctors, with real people (Clerk dev instance and the backend), at 390 and
// 1280 px. This file grows with each story; this part is story 1: save the doctors and call them.

const doctor = (name: string, extra: Record<string, unknown> = {}) => ({ name, specialty: '', phones: [], place: '', address: '', mapsUrl: '', note: '', ...extra })


const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function photo(): string {
  const filePath = path.join(os.tmpdir(), `receta-d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`)
  fs.writeFileSync(filePath, Buffer.from(PNG, 'base64'))
  return filePath
}

/** The rest of «Nueva consulta» (date, photo, one medication) so the doctor is the only thing that changes between tests. */
async function fillRestOfConsultation(page: Page) {
  await page.getByLabel('Fecha', { exact: true }).fill(localToday().day)
  await page.getByLabel('Foto de la receta').setInputFiles(photo())
  await expect(page.getByText('Listo')).toBeVisible({ timeout: 60_000 })
  await page.locator('[id="medications.0.name"]').fill('Amoxicilina')
  await page.locator('[id="medications.0.frequencyHours"]').fill('c/8 h')
  await page.locator('[id="medications.0.durationDays"]').fill('7 días')
  await page.locator('[id="medications.0.startTime"]').fill('08:00')
}

const withPhone = (phone: string) => ({ phones: [{ number: phone, label: '' }] })

for (const design of designs) {
  test.describe(`Doctores, ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('the owner sees the empty directory, adds a doctor with two phones, calls her and sees her detail', async ({ page }) => {
      await allowClerkOn(page)
      await seedChild(page, { withConsultation: false })
      await page.goto('/doctores')

      await expect(page.getByRole('heading', { name: 'Doctores', level: 1 })).toBeVisible()
      await expect(page.getByText(/^Aún no hay doctores\./)).toBeVisible()
      await page.getByRole('main').getByRole('link', { name: '+ Agregar doctor' }).click()

      await expect(page.getByRole('heading', { name: 'Agregar doctor', level: 1 })).toBeVisible()
      await page.getByLabel(/Nombre del doctor/).fill('Dra. Laura Méndez')
      await page.getByLabel('Especialidad (opcional)').fill('Pediatra')
      await page.getByLabel('Teléfono', { exact: true }).fill('33 1234 5678')
      await page.getByLabel('Etiqueta (opcional)').fill('Consultorio')
      await page.getByRole('button', { name: '+ Agregar otro teléfono' }).click()
      await expect(page.getByText('Son 2 teléfonos, el máximo.')).toBeVisible()
      await page.getByLabel('Teléfono 2', { exact: true }).fill('33 9876 5432')
      await page.getByLabel('Consultorio u hospital (opcional)').fill('Hospital Ángeles')
      await page.getByLabel('Dirección (opcional)').fill('Av. Patria 1555, Zapopan, Jal.')
      await expect(page.getByRole('link', { name: /en Google Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search/)
      await page.getByLabel('Nota (opcional)').fill('Atiende por la tarde.')
      await page.getByRole('button', { name: 'Guardar' }).click()

      // The detail: each phone with its label and its own «Llamar».
      await expect(page.getByRole('heading', { name: 'Dra. Laura Méndez', level: 1 })).toBeVisible()
      await expect(page.getByText('Teléfono · Consultorio')).toBeVisible()
      await expect(page.getByText('Teléfono · Celular')).toHaveCount(0)
      await expect(page.getByText('Av. Patria 1555, Zapopan, Jal.')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Abrir en Maps' })).toHaveAttribute('target', '_blank')
      const calls = page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })
      await expect(calls).toHaveCount(2)
      await expect(calls.first()).toHaveAttribute('href', 'tel:3312345678')
      await expect(calls.last()).toHaveAttribute('href', 'tel:3398765432')

      // The list: one doctor with her line and the first phone to call.
      await page.getByRole('link', { name: '← Doctores' }).click()
      await expect(page.getByText('1 doctor', { exact: true })).toBeVisible()
      const listCall = page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })
      await expect(listCall).toHaveAttribute('href', 'tel:3312345678')

      // bugfix/109: on the web the whole row opens the detail, and «Llamar» still gets its own click (a trial click checks the hit target).
      if (design.isWeb) {
        await listCall.click({ trial: true })
        const specialty = page.getByRole('main').getByText('Pediatra', { exact: true })
        const box = (await specialty.boundingBox())!
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await expect(page.getByRole('heading', { name: 'Dra. Laura Méndez', level: 1 })).toBeVisible()
      }
    })

    test('the list is alphabetical without counting «Dr.» or «Dra.», a doctor with no phone has no «Llamar» and nine bring the search', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const path = `/accounts/${owner.accountId}/doctors`
      await apiPost(request, owner.token, path, doctor('Dra. Sofía Ruiz', { specialty: 'Alergóloga' }))
      await apiPost(request, owner.token, path, doctor('Dr. Ricardo Salas', { specialty: 'Dentista', phones: [{ number: '33 1111 2222', label: '' }] }))
      await apiPost(request, owner.token, path, doctor('Dr. Andrés Paz', { specialty: 'Otorrino' }))
      await apiPost(request, owner.token, path, doctor('Dra. Laura Méndez', { specialty: 'Pediatra', place: 'Hospital Ángeles', phones: [{ number: '33 1234 5678', label: 'Consultorio' }] }))

      await page.goto('/doctores')
      await expect(page.getByText('4 doctores')).toBeVisible()
      await expect(page.getByRole('main').locator('a[href^="/doctores/"]').filter({ hasText: /^Dra?. / })).toContainText(['Dr. Andrés Paz', 'Dra. Laura Méndez', 'Dr. Ricardo Salas', 'Dra. Sofía Ruiz'])
      await expect(page.getByRole('main').getByRole('link', { name: /^Llamar a / })).toHaveCount(2)
      await expect(page.getByRole('searchbox')).toHaveCount(0)

      for (const n of ['Ana', 'Bruno', 'Carla', 'Diego', 'Elena']) await apiPost(request, owner.token, path, doctor(`Dr. ${n} Lima`, { specialty: n === 'Elena' ? 'Cardióloga' : '' }))
      await page.reload()
      await expect(page.getByText('9 doctores')).toBeVisible()
      await page.getByRole('searchbox', { name: 'Buscar por nombre o especialidad' }).fill('cardiologa')
      await expect(page.getByText('1 doctor', { exact: true })).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: /Elena Lima/ })).toBeVisible()
      await page.getByRole('searchbox').fill('zzz')
      await expect(page.getByText('No hay doctores con «zzz»')).toBeVisible()
    })

    test('the form shows the errors under the fields and sends nothing until they are fixed', async ({ page }) => {
      await allowClerkOn(page)
      await seedChild(page, { withConsultation: false })
      await page.goto('/doctores/nuevo')
      await page.getByLabel('Teléfono', { exact: true }).fill('33 12')
      await page.getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByText('Escribe el nombre del doctor.')).toBeVisible()
      await expect(page.getByText('Revisa el teléfono.')).toBeVisible()
      await page.getByLabel(/Nombre del doctor/).fill('Dr. Paz')
      await page.getByLabel('Teléfono', { exact: true }).fill('33 1234 5678')
      await page.getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByRole('heading', { name: 'Dr. Paz', level: 1 })).toBeVisible()
    })

    test('a Tutor of the family sees and adds to the same directory', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      await apiPost(request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez', { phones: [{ number: '33 1234 5678', label: '' }] }))
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'tutor'))

      await guest.page.goto('/doctores')
      await expect(guest.page.getByText('1 doctor', { exact: true })).toBeVisible()
      await expect(guest.page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
      await guest.page.getByRole('main').getByRole('link', { name: '+ Agregar doctor' }).click()
      await guest.page.getByLabel(/Nombre del doctor/).fill('Dr. Ricardo Salas')
      await guest.page.getByRole('button', { name: 'Guardar' }).click()
      await expect(guest.page.getByRole('heading', { name: 'Dr. Ricardo Salas', level: 1 })).toBeVisible()

      // The owner sees what the Tutor added.
      await page.goto('/doctores')
      await expect(page.getByText('2 doctores')).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: /Ricardo Salas/ })).toBeVisible()
    })

    // ---- Story 2: choose the doctor in a consultation and in an appointment.

    test('«Nueva consulta» suggests the directory as «Dra» is typed, chooses one and the detail links to it', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const created = await apiPost(page.context().request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez', { specialty: 'Pediatra', ...withPhone('33 1234 5678') }))
      await apiPost(page.context().request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Sofía Ruiz', { specialty: 'Alergóloga' }))
      await page.goto(`/children/${owner.childId}/consultations/new`)

      const field = page.getByRole('combobox', { name: 'Doctor' })
      await field.fill('Dra')
      await expect(page.getByRole('option')).toHaveCount(2)
      await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
      await page.getByRole('option', { name: /Laura Méndez/ }).click()
      await expect(page.getByRole('group', { name: 'Doctor elegido' })).toContainText('Pediatra')
      await fillRestOfConsultation(page)
      await page.getByRole('button', { name: 'Guardar consulta' }).click()

      // The detail: the name is a link to the doctor, with «Llamar».
      const link = page.getByRole('main').getByRole('link', { name: 'Dra. Laura Méndez', exact: true })
      await expect(link).toHaveAttribute('href', `/doctores/${created.id}`)
      await expect(page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
    })

    test('a name that is not in the directory is saved as written, and «Guardar en el directorio» keeps what was typed', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      await page.goto(`/children/${owner.childId}/consultations/new`)

      await page.getByRole('combobox', { name: 'Doctor' }).fill('Dr. Ernesto Vela')
      await page.getByRole('button', { name: 'Tos', exact: true }).click()
      await expect(page.getByText('«Dr. Ernesto Vela» no está en tu directorio. Se guardará escrito así en esta consulta.')).toBeVisible()
      await page.getByRole('button', { name: 'Guardar en el directorio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Guardar en el directorio' })
      await expect(dialog.getByLabel(/Nombre del doctor/)).toHaveValue('Dr. Ernesto Vela')
      await dialog.getByLabel(/Especialidad/).fill('Cardiólogo')
      await dialog.getByRole('button', { name: 'Guardar', exact: true }).click()

      // Nothing was lost and the doctor is chosen.
      await expect(page.getByRole('group', { name: 'Doctor elegido' })).toContainText('Cardiólogo')
      await expect(page.getByRole('button', { name: 'Tos', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await fillRestOfConsultation(page)
      await page.getByRole('button', { name: 'Guardar consulta' }).click()
      await expect(page.getByRole('main').getByRole('link', { name: 'Dr. Ernesto Vela' })).toHaveAttribute('href', /\/doctores\//)

      await page.goto('/doctores')
      await expect(page.getByText('1 doctor', { exact: true })).toBeVisible()
    })

    test('«Nueva cita» chooses the doctor from the directory and does not fill the place', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const created = await apiPost(page.context().request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez', { specialty: 'Pediatra', place: 'Hospital Ángeles' }))
      await page.goto(`/children/${owner.childId}/citas/nueva`)

      await page.getByRole('combobox', { name: '¿Con quién es la cita?' }).fill('Dra')
      await page.getByRole('option', { name: /Laura Méndez/ }).click()
      await expect(page.getByRole('group', { name: 'Doctor elegido' })).toBeVisible()
      await expect(page.getByLabel(/^Lugar/)).toHaveValue('')
      await page.getByLabel('Fecha de la cita').fill(localDayAfter(5))
      await pickTime(page, 'Hora de la cita', '10:30')
      await page.getByRole('button', { name: 'Guardar cita' }).click()
      await expect(page).not.toHaveURL(/citas\/nueva/)

      await page.goto(`/children/${owner.childId}/citas`)
      await expect(page.getByRole('main').getByRole('link', { name: 'Dra. Laura Méndez' })).toHaveAttribute('href', `/doctores/${created.id}`)
    })

    // ---- Story 3: from the consultation and the appointment to the doctor, and back.

    test('a consultation with a name written by hand offers «Guardar en el directorio» and then it links, and the doctor lists it', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      await page.goto(`/consultations/${owner.consultationId}`)

      await expect(page.getByRole('main').getByRole('link', { name: 'Dra. Laura Cázares' })).toHaveCount(0)
      await page.getByRole('main').getByRole('button', { name: 'Guardar en el directorio' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click()

      const link = page.getByRole('main').getByRole('link', { name: 'Dra. Laura Cázares' })
      await expect(link).toBeVisible()
      await expect(page.getByRole('main').getByRole('button', { name: 'Guardar en el directorio' })).toHaveCount(0)
      await link.click()
      await expect(page.getByRole('heading', { name: 'Dra. Laura Cázares', level: 1 })).toBeVisible()
      await expect(page.getByRole('heading', { name: /Consultas con este doctor/ })).toBeVisible()
      await expect(page.getByRole('main').locator(`a[href="/consultations/${owner.consultationId}"]`)).toContainText('Mateo')
      await expect(page.getByText('Sin citas por venir con este doctor.')).toBeVisible()
    })

    test('an appointment card offers the same, and the doctor lists it under «Próximas citas»', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      await appointmentViaApi(page.context().request, owner.token, owner.consultationId as string)
      await page.goto(`/children/${owner.childId}/citas`)

      await page.getByRole('main').getByRole('button', { name: 'Guardar en el directorio' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click()
      const link = page.getByRole('main').getByRole('link', { name: 'Dra. Laura Cázares' })
      await expect(link).toBeVisible()
      await link.click()
      await expect(page.getByRole('heading', { name: /Próximas citas/ })).toBeVisible()
      await expect(page.getByRole('main').locator(`a[href="/children/${owner.childId}/citas"]`)).toContainText('Mateo')
    })

    test('a Caregiver sees the link and «Llamar» but nothing to save, and the doctor lists what they can open', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const created = await apiPost(request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez', withPhone('33 1234 5678')))
      const consultation = await apiPost(request, owner.token, `/children/${owner.childId}/consultations`, {
        doctorName: 'Dra. Laura Méndez',
        doctorId: created.id,
        consultDate: localToday().day,
        photoBase64: PNG,
        notes: 'Tos',
        medications: [{ name: 'Amoxicilina', frequencyHours: 8, durationDays: 3, startTime: '08:00' }],
        utcOffsetMinutes: localToday().offset,
      })
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'caregiver'))

      await guest.page.goto(`/consultations/${consultation.id}`)
      await expect(guest.page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
      await expect(guest.page.getByRole('main').getByRole('button', { name: 'Guardar en el directorio' })).toHaveCount(0)
      await guest.page.goto(`/doctores/${created.id}`)
      await expect(guest.page.getByRole('main').locator(`a[href="/consultations/${consultation.id}"]`)).toContainText('Mateo')
      await expect(guest.page.getByRole('link', { name: 'Editar' })).toHaveCount(0)
    })

    // ---- Story 4: add from the names already written in consultations.

    /** A consultation of the child with the doctor's name written by hand (never linked to the directory). */
    async function consultationNamed(request: import('@playwright/test').APIRequestContext, owner: { token: string; childId: string }, name: string) {
      return apiPost(request, owner.token, `/children/${owner.childId}/consultations`, {
        doctorName: name,
        consultDate: localToday().day,
        photoBase64: PNG,
        notes: '',
        medications: [{ name: 'Amoxicilina', frequencyHours: 8, durationDays: 3, startTime: '08:00' }],
        utcOffsetMinutes: localToday().offset,
      })
    }

    test('«Agregar desde tus consultas» lists «Dr Pérez» and «Dr. Perez» apart; with the box it links, without it it stays text', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const first = await consultationNamed(request, owner, 'Dr Pérez')
      await consultationNamed(request, owner, 'Dr Pérez')
      const second = await consultationNamed(request, owner, 'Dr. Perez')
      await page.goto('/doctores')

      await page.getByRole('main').getByRole('link', { name: 'Agregar desde tus consultas · 2 nombres' }).click()
      await expect(page.getByRole('heading', { name: 'Agregar desde tus consultas', level: 1 })).toBeVisible()
      await expect(page.getByText('2 consultas · última el', { exact: false })).toBeVisible()
      await expect(page.getByText('1 consulta ·', { exact: false })).toBeVisible()

      // With the box: the two consultations of «Dr Pérez» come to the doctor.
      await page.getByRole('button', { name: 'Agregar a Dr Pérez al directorio' }).click()
      await expect(page.getByLabel(/Nombre del doctor/)).toHaveValue('Dr Pérez')
      const box = page.getByRole('checkbox', { name: 'Ligar las 2 consultas con este nombre' })
      await expect(box).not.toBeChecked()
      await box.check()
      await page.getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByRole('heading', { name: 'Dr Pérez', level: 1 })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Consultas con este doctor' })).toContainText('2')
      await expect(page.getByRole('main').locator(`a[href="/consultations/${first.id}"]`)).toBeVisible()

      // Without the box: the doctor is added and the consultation keeps the name as text.
      await page.goto('/doctores/desde-consultas')
      await expect(page.getByText('1 nombre', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Agregar a Dr. Perez al directorio' }).click()
      await expect(page.getByRole('checkbox', { name: 'Ligar la consulta con este nombre' })).not.toBeChecked()
      await page.getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByRole('heading', { name: 'Dr. Perez', level: 1 })).toBeVisible()
      await expect(page.getByText('Aún no hay consultas ligadas a este doctor.')).toBeVisible()
      await page.goto(`/consultations/${second.id}`)
      await expect(page.getByRole('main').getByRole('link', { name: 'Dr. Perez' })).toHaveCount(0)
      await expect(page.getByRole('main').getByText('Dr. Perez').first()).toBeVisible()
    })

    // ---- Story 5: correct and remove.

    test('the doctor is corrected and, once removed, the consultation keeps the name as text', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page)
      const request = page.context().request
      const created = await apiPost(request, owner.token, `/accounts/${owner.accountId}/doctors`, {
        ...doctor('Dra. Laura Cázares', { specialty: 'Pediatra', place: 'Hospital Ángeles' }),
        linkConsultationIds: [owner.consultationId],
      })
      await page.goto(`/doctores/${created.id}`)

      await page.getByRole('link', { name: 'Editar' }).click()
      await expect(page.getByRole('heading', { name: 'Editar doctor', level: 1 })).toBeVisible()
      await expect(page.getByLabel(/Nombre del doctor/)).toHaveValue('Dra. Laura Cázares')
      await page.getByLabel('Consultorio u hospital (opcional)').fill('Hospital Real')
      await page.getByRole('button', { name: 'Guardar' }).click()
      await expect(page.getByText('Hospital Real').first()).toBeVisible()

      await page.getByRole('button', { name: 'Quitar del directorio' }).click()
      const dialog = page.getByRole('dialog', { name: '¿Quitar a Dra. Laura Cázares del directorio?' })
      await expect(dialog).toContainText('La consulta que ya tiene su nombre lo conserva')
      await dialog.getByRole('button', { name: 'Cancelar' }).click()
      await expect(dialog).toHaveCount(0)
      await page.getByRole('button', { name: 'Quitar del directorio' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Quitar del directorio' }).click()
      await expect(page.getByText(/^Aún no hay doctores\./)).toBeVisible()

      await page.goto(`/consultations/${owner.consultationId}`)
      await expect(page.getByRole('main').getByRole('link', { name: 'Dra. Laura Cázares' })).toHaveCount(0)
      await expect(page.getByRole('main').getByText('Dra. Laura Cázares').first()).toBeVisible()
    })

    // ---- Story 6: who can do what.

    test('a Caregiver sees and calls with the note and nothing to add, and the server refuses their POST', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      await apiPost(request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez', withPhone('33 1234 5678')))
      await consultationNamed(request, owner, 'Dr Pérez')
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'caregiver'))

      await guest.page.goto('/doctores')
      await expect(guest.page.getByText('1 doctor', { exact: true })).toBeVisible()
      await expect(guest.page.getByRole('note')).toContainText('Puedes ver y llamar a los doctores.')
      await expect(guest.page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
      await expect(guest.page.getByRole('link', { name: '+ Agregar doctor' })).toHaveCount(0)
      await expect(guest.page.getByRole('link', { name: /Agregar desde tus consultas/ })).toHaveCount(0)

      const refused = await guest.context.request.post(`http://localhost:8080/accounts/${owner.accountId}/doctors`, {
        data: doctor('Dr. Intruso'),
        headers: { Authorization: `Bearer ${guest.token}` },
      })
      expect(refused.status()).toBe(403)
      // The add form is not even offered to them: the page sends them back to the list.
      await guest.page.goto('/doctores/nuevo')
      await expect(guest.page).toHaveURL(/\/doctores$/)
      await expect(guest.page.getByLabel(/Nombre del doctor/)).toHaveCount(0)
    })

    test('«Doctores» is in «Lo demás» of the home (phone) and in the sidebar (web) with how many are saved', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      await apiPost(page.context().request, owner.token, `/accounts/${owner.accountId}/doctors`, doctor('Dra. Laura Méndez'))
      await page.goto('/home')
      if (design.name === 'web') {
        await page.getByRole('complementary').getByRole('link', { name: 'Doctores' }).click()
      } else {
        const row = page.getByRole('navigation', { name: 'Más opciones' }).getByRole('link', { name: /Doctores/ })
        await expect(row).toContainText('1 doctor guardado')
        await row.click()
      }
      await expect(page).toHaveURL(/\/doctores$/)
      await expect(page.getByRole('heading', { name: 'Doctores', level: 1 })).toBeVisible()
    })
  })
}
