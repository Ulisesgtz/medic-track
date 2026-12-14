import { createHmac } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { apiPost, expect, PNG_BASE64 } from './helpers'

// The set-up of the screen of a tapped dose reminder (specs/085), shared by toma-desde-el-aviso.spec.ts and modo-oscuro.spec.ts.
// A browser can't receive a real push here (specs/011, research R12), so what the service worker does is done by hand: the reminder's
// own token is made the way the server does (HMAC with REMINDER_ACTION_SECRET, actiontoken.go), the reminder is saved in the cache the
// service worker would (`peditrack-notice`, under a random id) and the address it would open is opened.

/** The signed token of a reminder (the same format as backend/internal/reminder/actiontoken.go). */
export function actionToken(doseId: string, deviceId: string, expiresAt: Date): string {
  const secret = process.env.REMINDER_ACTION_SECRET
  if (!secret) throw new Error('REMINDER_ACTION_SECRET is not set: it must be the one the API under test runs with')
  const encoded = Buffer.from(`${doseId}.${deviceId}.${Math.floor(expiresAt.getTime() / 1000)}`).toString('base64url')
  return `${encoded}.${createHmac('sha256', secret).update(encoded).digest('base64url')}`
}

export const pad = (n: number) => String(n).padStart(2, '0')

/** A treatment that began `minutesAgo` minutes ago (every 8 h for two days): its first dose is due now, the next ones are ahead. */
export async function treatment(request: APIRequestContext, token: string, childId: string, minutesAgo = 5) {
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

export async function registerDevice(request: APIRequestContext, token: string, accountId: string): Promise<string> {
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
export async function tapReminder(page: Page, payload: Record<string, unknown>) {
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

export const reminder = (consultationId: string, doseId: string, scheduledAt: string, token: string) => ({
  kind: 'detailed', doseId, consultationId, scheduledAt, medication: 'Amoxicilina', child: 'Mateo', actionToken: token,
})

