import { createHmac } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { acceptViaApi, allowClerkOn, apiPost, designs, expect, inviteViaApi, PNG_BASE64, secondPerson, seedChild, test } from './helpers'

// specs/085-tomada-desde-el-aviso: tapping the body of a dose's reminder opens `/toma#<id>`, the screen of THAT dose. A browser can't
// receive a real push here (specs/011, research R12), so what the service worker does is done by hand: the test makes the reminder's own
// token the way the server does (HMAC with REMINDER_ACTION_SECRET, actiontoken.go), saves the reminder in the cache the service worker
// would (`peditrack-notice`, under a random id) and opens the address it would open. What is checked is the screen and the API behind it.

const API = 'http://localhost:8080'

/** The signed token of a reminder (the same format as backend/internal/reminder/actiontoken.go). */
function actionToken(doseId: string, deviceId: string, expiresAt: Date): string {
  const secret = process.env.REMINDER_ACTION_SECRET
  if (!secret) throw new Error('REMINDER_ACTION_SECRET is not set: it must be the one the API under test runs with')
  const encoded = Buffer.from(`${doseId}.${deviceId}.${Math.floor(expiresAt.getTime() / 1000)}`).toString('base64url')
  return `${encoded}.${createHmac('sha256', secret).update(encoded).digest('base64url')}`
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A treatment that began `minutesAgo` minutes ago (every 8 h for two days): its first dose is due now, the next ones are ahead. */
async function treatment(request: APIRequestContext, token: string, childId: string, minutesAgo = 5) {
  const start = new Date(Date.now() - minutesAgo * 60_000)
  const created = await apiPost(request, token, `/children/${childId}/consultations`, {
    doctorName: 'Dra. Laura Cázares',
    consultDate: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    photoBase64: PNG_BASE64,
    notes: '',
    utcOffsetMinutes: -start.getTimezoneOffset(),
    medications: [{ name: 'Amoxicilina', frequencyHours: 8, durationDays: 2, startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}` }],
  })
  const doses: { id: string; scheduledAt: string }[] = created.medications[0].doses
  const sorted = [...doses].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
  return { consultationId: created.id as string, medicationId: created.medications[0].id as string, due: sorted[0], next: sorted[1] }
}

async function registerDevice(request: APIRequestContext, token: string, accountId: string): Promise<string> {
  const device = await apiPost(request, token, `/accounts/${accountId}/reminder-devices`, {
    endpoint: `https://fcm.googleapis.com/fcm/send/e2e-toma-${Math.random().toString(36).slice(2)}`,
    keys: { p256dh: 'e2e-p256dh', auth: 'e2e-auth' },
  })
  return device.id as string
}

/**
 * Does what the service worker does when the body of the reminder is tapped: saves the reminder in the cache under a random id and
 * opens `/toma#<id>`. The app is already open, so it is opened inside the same document (history + popstate, as a link would): Playwright's
 * WebKit forgets what a window wrote to Cache Storage as soon as the document changes, which the real service worker (a long-lived
 * context that writes before it opens the window) never does.
 */
async function tapReminder(page: Page, payload: Record<string, unknown>) {
  await page.goto('/home')
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(async (reminder) => {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const cache = await caches.open('peditrack-notice')
    await cache.put('/__aviso/' + id, new Response(JSON.stringify({ payload: reminder, savedAt: Date.now() })))
    window.history.pushState(null, '', '/toma#' + id)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, payload)
}

const reminder = (consultationId: string, doseId: string, scheduledAt: string, token: string) => ({
  kind: 'detailed', doseId, consultationId, scheduledAt, medication: 'Amoxicilina', child: 'Mateo', actionToken: token,
})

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
