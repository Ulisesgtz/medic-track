import { acceptViaApi, allowClerkOn, apiPost, designs, expect, inviteViaApi, secondPerson, seedChild, test } from './helpers'

// specs/099-directorio-doctores: the family's directory of doctors, with real people (Clerk dev instance and the backend), at 390 and
// 1280 px. This file grows with each story; this part is story 1: save the doctors and call them.

const doctor = (name: string, extra: Record<string, unknown> = {}) => ({ name, specialty: '', phones: [], place: '', address: '', mapsUrl: '', note: '', ...extra })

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
      await expect(page.getByRole('main').getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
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
  })
}
