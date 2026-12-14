import { expectNoA11yViolations } from './a11y'
import { apiPost, acceptViaApi, allowClerkOn, designs, expect, inviteViaApi, secondPerson, seedChild, test } from './helpers'
import { actionToken, reminder, registerDevice, tapReminder, treatment } from './tomaHelpers'

// specs/085-tomada-desde-el-aviso: tapping the body of a dose's reminder opens `/toma#<id>`, the screen of THAT dose. A browser can't
// receive a real push here (specs/011, research R12), so what the service worker does is done by hand: the test makes the reminder's own
// token the way the server does (HMAC with REMINDER_ACTION_SECRET, actiontoken.go), saves the reminder in the cache the service worker
// would (`peditrack-notice`, under a random id) and opens the address it would open. What is checked is the screen and the API behind it.

const API = 'http://localhost:8080'

for (const design of designs) {
  test.describe(`«Tomada» al tocar el aviso (${design.name})`, () => {
    test.use({ viewport: design.viewport })

    test('marks the dose from the screen and the consultation shows it marked', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const device = await registerDevice(request, owner.token, owner.accountId)
      const { consultationId, due } = await treatment(request, owner.token, owner.childId)
      const token = actionToken(due.id, device, new Date(Date.now() + 3_600_000))

      await tapReminder(page, reminder(consultationId, due.id, due.scheduledAt, token))
      await expect(page.getByRole('heading', { name: 'Toma programada' })).toBeFocused()
      await expect(page.getByText('Amoxicilina · Mateo')).toBeVisible()
      expect(page.url()).not.toContain(token)
      expect(page.url()).not.toContain('Amoxicilina')
      await expectNoA11yViolations(page, `toma pendiente (${design.name})`)

      await page.getByRole('button', { name: 'Tomada' }).click()
      await expect(page.getByText(/^Marcada a las \d\d:\d\d$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Tomada' })).toHaveCount(0)
      await expectNoA11yViolations(page, `toma marcada (${design.name})`)

      const detail = await request.get(`${API}/consultations/${consultationId}`, { headers: { Authorization: `Bearer ${owner.token}` } })
      const doses: { id: string; taken: boolean }[] = (await detail.json()).medications[0].doses
      expect(doses.find((d) => d.id === due.id)?.taken).toBe(true)

      // «Ver detalle» goes to that consultation, which shows the dose marked.
      await page.getByRole('link', { name: 'Ver detalle' }).click()
      await expect(page).toHaveURL(new RegExp(`/consultations/${consultationId}$`))
    })

    test('says who marked it first when somebody else already did', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const guest = await secondPerson(browser, design)
      const request = page.context().request
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email))
      const device = await registerDevice(request, owner.token, owner.accountId)
      const { consultationId, due } = await treatment(request, owner.token, owner.childId)
      const marked = await guest.context.request.patch(`${API}/consultations/${consultationId}/doses/${due.id}`, {
        data: { taken: true },
        headers: { Authorization: `Bearer ${guest.token}` },
      })
      expect(marked.status()).toBe(200)

      await tapReminder(page, reminder(consultationId, due.id, due.scheduledAt, actionToken(due.id, device, new Date(Date.now() + 3_600_000))))
      await expect(page.getByText(/^Ya está marcada · por Luis, \d\d:\d\d$/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Tomada' })).toHaveCount(0)
      await expectNoA11yViolations(page, `toma marcada por otra persona (${design.name})`)
      await guest.context.close()
    })

    test('a dose canceled by ending the treatment is no longer available', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const device = await registerDevice(request, owner.token, owner.accountId)
      const { consultationId, medicationId, due, next } = await treatment(request, owner.token, owner.childId)
      await apiPost(request, owner.token, `/consultations/${consultationId}/medications/${medicationId}/end`, {})

      await tapReminder(page, reminder(consultationId, next.id, next.scheduledAt, actionToken(next.id, device, new Date(Date.now() + 3_600_000))))
      await expect(page.getByText('Esta toma ya no está disponible.')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Tomada' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Ir al inicio' })).toBeVisible()
      await expectNoA11yViolations(page, `toma cancelada (${design.name})`)

      // The server never marked it, and what had already come can still be marked.
      const detail = await request.get(`${API}/consultations/${consultationId}`, { headers: { Authorization: `Bearer ${owner.token}` } })
      const doses: { id: string; taken: boolean }[] = (await detail.json()).medications[0].doses
      expect(doses.find((d) => d.id === next.id)?.taken).toBe(false)
      expect(doses.find((d) => d.id === due.id)?.taken).toBe(false)
    })

    test('an expired reminder says so and offers to open the app; a reminder that was not saved is not found', async ({ page }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const device = await registerDevice(request, owner.token, owner.accountId)
      const { consultationId, due } = await treatment(request, owner.token, owner.childId)

      await tapReminder(page, reminder(consultationId, due.id, due.scheduledAt, actionToken(due.id, device, new Date(Date.now() - 60_000))))
      await expect(page.getByText('Este aviso ya venció.')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Abrir PediTrack' })).toBeVisible()
      await expectNoA11yViolations(page, `aviso vencido (${design.name})`)

      // Opening the same address again: the reminder was read once and deleted from the phone.
      await page.reload()
      await expect(page.getByText('No encontramos este aviso.')).toBeVisible()
    })
  })
}
