import type { APIRequestContext } from '@playwright/test'
import {
  acceptViaApi,
  allowClerkOn,
  designs,
  expect,
  inviteViaApi,
  invitationUrl,
  secondPerson,
  seedActiveSubscription,
  seedChild,
  setAccountPlan,
  test,
} from './helpers'

// specs/096-familia-doble-cobro: what the invitation says and does for a person who already pays or who already owns a family,
// at 390 and 1280 px, with real people in their own browsers (Clerk dev instance + the backend started with
// PAYMENTS_DRIVER=fake). The subscription of the person who pays is seeded in the database (`seedActiveSubscription`).

const API = 'http://localhost:8080'

/** The state of the subscription of an account, as `/planes` reads it. */
async function subscriptionStatus(request: APIRequestContext, token: string, accountId: string) {
  const res = await request.get(`${API}/accounts/${accountId}/subscription`, { headers: { Authorization: `Bearer ${token}` } })
  expect(res.ok(), `GET subscription -> ${res.status()}`).toBeTruthy()
  return (await res.json()).subscription?.status as string | undefined
}

for (const design of designs) {
  test.describe(`Aceptar una invitación (plan propio y familia propia), ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('a person with an active subscription is told about it, accepts, cancels their renewal and keeps the plan until the end', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const guest = await secondPerson(browser, design)
      await seedActiveSubscription(guest.accountId!)
      const invitation = await inviteViaApi(page.context().request, owner.token, guest.email)

      await guest.page.goto(invitationUrl(invitation))
      await expect(guest.page.getByText('Tu plan propio sigue activo.')).toBeVisible()
      await expect(guest.page.getByText(/Se renueva el \d{1,2} \w{3} \d{4}/)).toBeVisible()
      await guest.page.getByRole('button', { name: 'Aceptar' }).click()

      // Step C: it stays on the card, nothing is canceled until it is confirmed.
      await expect(guest.page.getByRole('heading', { name: 'Ya eres parte de la familia de Ana.' })).toBeVisible()
      await expect(guest.page.getByText(/No hay reembolso de lo ya pagado/)).toBeVisible()
      expect(await subscriptionStatus(guest.context.request, guest.token, guest.accountId!)).toBe('active')

      await guest.page.getByRole('button', { name: 'Cancelar mi renovación' }).click()
      const dialog = guest.page.getByRole('dialog')
      await expect(dialog.getByText('¿Cancelar la renovación?')).toBeVisible()
      await dialog.getByRole('button', { name: 'Cancelar renovación' }).click()

      await expect(guest.page.getByText(/Listo: tu renovación quedó cancelada\. Conservas tu plan hasta el/)).toBeVisible()
      expect(await subscriptionStatus(guest.context.request, guest.token, guest.accountId!)).toBe('canceled')
      await guest.page.getByRole('button', { name: 'Continuar' }).click()
      await expect(guest.page).toHaveURL(/\/home/)

      // Planes says the plan is the family's (it has no renewal line for a covered person: the state is read through the API above).
      await guest.page.goto('/planes')
      await expect(guest.page.getByText('Tu plan es el de la familia de Ana. No pagas nada.')).toBeVisible()
      await guest.context.close()
    })

    test('«Ahora no» leaves the renewal as it was', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const guest = await secondPerson(browser, design)
      await seedActiveSubscription(guest.accountId!)
      const invitation = await inviteViaApi(page.context().request, owner.token, guest.email)

      await guest.page.goto(invitationUrl(invitation))
      // Accepting never waits for the subscription to be read (it is not blocked if it is slow), so wait for the notice first.
      await expect(guest.page.getByText('Tu plan propio sigue activo.')).toBeVisible()
      await guest.page.getByRole('button', { name: 'Aceptar' }).click()
      await expect(guest.page.getByRole('heading', { name: 'Ya eres parte de la familia de Ana.' })).toBeVisible()
      await guest.page.getByRole('button', { name: 'Ahora no' }).click()

      await expect(guest.page).toHaveURL(/\/home/)
      expect(await subscriptionStatus(guest.context.request, guest.token, guest.accountId!)).toBe('active')
      await guest.context.close()
    })

    test('a plan given by hand gets the short notice and goes straight in, with nothing to cancel', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const guest = await secondPerson(browser, design)
      await setAccountPlan(guest.accountId!, 'paid')
      const invitation = await inviteViaApi(page.context().request, owner.token, guest.email)

      await guest.page.goto(invitationUrl(invitation))
      await expect(guest.page.getByText('La familia de Ana incluye el plan completo para ti.')).toBeVisible()
      await expect(guest.page.getByText('Tu plan propio sigue activo.')).toHaveCount(0)
      await guest.page.getByRole('button', { name: 'Aceptar' }).click()

      await expect(guest.page).toHaveURL(/\/home/)
      await expect(guest.page.getByRole('button', { name: 'Cancelar mi renovación' })).toHaveCount(0)
      await guest.context.close()
    })

    test('an owner with a person in their family sees why they cannot accept, and the server refuses too', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const member = await secondPerson(browser, design)
      await acceptViaApi(member.context.request, member.token, await inviteViaApi(page.context().request, owner.token, member.email))

      // Another family, on the paid plan, invites the owner.
      const other = await secondPerson(browser, design, { firstName: 'Berta' })
      await setAccountPlan(other.accountId!, 'paid')
      const invitation = await inviteViaApi(other.context.request, other.token, owner.email)

      await page.goto(invitationUrl(invitation))
      await expect(page.getByText('Antes de unirte a otra familia,')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Aceptar' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Ir a Familia' })).toHaveAttribute('href', '/familia')

      const res = await page.context().request.post(`${API}/family/invitations/accept`, {
        data: { token: invitation.token },
        headers: { Authorization: `Bearer ${owner.token}` },
      })
      expect(res.status()).toBe(409)
      expect((await res.json()).error).toBe('owner_has_guests')

      await member.context.close()
      await other.context.close()
    })

    test('an owner with nobody in their family accepts another family\'s invitation', async ({ page, browser }) => {
      await allowClerkOn(page)
      const owner = await seedChild(page, { withConsultation: false })
      const other = await secondPerson(browser, design, { firstName: 'Berta' })
      await setAccountPlan(other.accountId!, 'paid')
      const invitation = await inviteViaApi(other.context.request, other.token, owner.email)

      await page.goto(invitationUrl(invitation))
      await expect(page.getByRole('heading', { name: 'Berta te invita a su familia' })).toBeVisible()
      await page.getByRole('button', { name: 'Aceptar' }).click()

      // She has a child of her own, so the next screen is the choice about it (specs/074).
      await expect(page).toHaveURL(/\/familia\/como-seguir/)
      await other.context.close()
    })
  })
}
