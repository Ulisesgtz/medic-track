import { describe, expect, it, vi } from 'vitest'
import { openNotice, type ReminderPayload } from './notification'
import { NOTICE_CACHE } from '../doseNotice/noticeStore'

// specs/085: tapping the BODY of a dose's reminder opens that dose's own screen, with nothing about it in the address.

const origin = 'https://app.test'
const payload = (extra: Partial<ReminderPayload> = {}): ReminderPayload => ({
  kind: 'detailed', doseId: 'd1', consultationId: 'c1', scheduledAt: '2026-12-01T14:00:00Z', medication: 'Amoxicilina', child: 'Mateo', actionToken: 'tok-secret', ...extra,
})

function fakes(failCache = false) {
  const saved: { name: string; key: string; body: string }[] = []
  const cache = {
    keys: async () => [],
    match: async () => undefined,
    delete: async () => true,
    put: async (key: string, response: Response) => void saved.push({ name: NOTICE_CACHE, key, body: await response.text() }),
  }
  const storage = { open: failCache ? vi.fn().mockRejectedValue(new Error('no cache')) : vi.fn().mockResolvedValue(cache) }
  const clients = { matchAll: vi.fn().mockResolvedValue([]), openWindow: vi.fn().mockResolvedValue(undefined) }
  return { saved, storage, clients }
}

describe('openNotice', () => {
  it('keeps the reminder in the cache and opens /toma with only a random id', async () => {
    const { saved, storage, clients } = fakes()
    await openNotice(payload(), { storage, clients, origin })

    expect(saved).toHaveLength(1)
    expect(JSON.parse(saved[0].body).payload.actionToken).toBe('tok-secret')
    const [url] = clients.openWindow.mock.calls[0] as [string]
    expect(url).toMatch(new RegExp(`^${origin}/toma#[A-Za-z0-9_-]{22}$`))
    // Ids long enough that the 22 random characters cannot hold them by chance (with 'd1' it failed once in CI).
    const ids = { doseId: 'dose-0f3e9a71b2c4', consultationId: 'consult-7d2c51e8a9b0' }
    const other = fakes()
    await openNotice(payload(ids), { storage: other.storage, clients: other.clients, origin })
    const [idsUrl] = other.clients.openWindow.mock.calls[0] as [string]
    for (const secret of ['tok-secret', 'Amoxicilina', 'Mateo']) expect(url).not.toContain(secret)
    for (const id of Object.values(ids)) expect(idsUrl).not.toContain(id)
  })

  it('does the same for a supplement, an activity and a child phone, whose screen is /toma too', async () => {
    for (const extra of [{ routineId: 'r1', source: 'supplement' as const }, { routineId: 'r1', source: 'activity' as const }, { scope: 'child' as const }]) {
      const { storage, clients } = fakes()
      await openNotice(payload(extra), { storage, clients, origin })
      expect((clients.openWindow.mock.calls[0] as [string])[0]).toContain('/toma#')
    }
  })

  it('goes where it always did for an appointment, and for a reminder with no token', async () => {
    const appointment = fakes()
    await openNotice(payload({ source: 'appointment', doseId: '', appointmentId: 'a1', actionToken: undefined }), { ...appointment, origin })
    expect(appointment.clients.openWindow).toHaveBeenCalledWith(`${origin}/consultations/c1`)
    expect(appointment.saved).toEqual([])

    const noToken = fakes()
    await openNotice(payload({ actionToken: undefined }), { ...noToken, origin })
    expect(noToken.clients.openWindow).toHaveBeenCalledWith(`${origin}/consultations/c1`)
  })

  it('still opens the old target when the cache fails, so a tap never does nothing', async () => {
    const { storage, clients } = fakes(true)
    await openNotice(payload(), { storage, clients, origin })
    expect(clients.openWindow).toHaveBeenCalledWith(`${origin}/consultations/c1`)
  })

  it('brings an open window of the app to the screen', async () => {
    const { storage, clients } = fakes()
    const navigate = vi.fn().mockResolvedValue(undefined)
    clients.matchAll.mockResolvedValue([{ url: `${origin}/home`, focus: vi.fn().mockResolvedValue(undefined), navigate }])
    await openNotice(payload(), { storage, clients, origin })
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${origin}/toma#`)))
    expect(clients.openWindow).not.toHaveBeenCalled()
  })
})
