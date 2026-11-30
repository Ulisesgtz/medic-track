import { describe, expect, it } from 'vitest'
import type { ReminderPayload } from '../reminders/notification'
import { fakeStorage, stubCaches } from './fakeCaches.test-utils'
import { NOTICE_CACHE, NOTICE_MAX_AGE_MS, saveNotice, takeNotice, takeNoticeOnce } from './noticeStore'

// specs/085, R2: the reminder a tap opens waits in a cache of its own, under a random id, until the screen reads it once.

const payload: ReminderPayload = { kind: 'detailed', doseId: 'd1', consultationId: 'c1', scheduledAt: '2026-12-01T14:00:00Z', medication: 'Amoxicilina', child: 'Mateo', actionToken: 'tok' }

describe('noticeStore', () => {
  it('keeps the reminder under a random id in its own cache and gives it back once', async () => {
    const { storage, entries, opened } = fakeStorage()
    const id = await saveNotice(storage, payload, 1000)
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(opened).toEqual([NOTICE_CACHE])
    expect(entries.size).toBe(1)
    expect(id).not.toContain('Amoxicilina')

    expect(await takeNotice(storage, id, 2000)).toEqual(payload)
    expect(entries.size).toBe(0)
    expect(await takeNotice(storage, id, 2000)).toBeNull()
  })

  it('gives a different id every time', async () => {
    const { storage } = fakeStorage()
    expect(await saveNotice(storage, payload)).not.toBe(await saveNotice(storage, payload))
  })

  it('does not look for anything that is not one of its ids', async () => {
    const { storage, opened } = fakeStorage()
    expect(await takeNotice(storage, '')).toBeNull()
    expect(await takeNotice(storage, '../../etc')).toBeNull()
    expect(opened).toEqual([])
  })

  it('forgets a reminder a day old, and cleans the old ones when it saves a new one', async () => {
    const { storage, entries } = fakeStorage()
    const old = await saveNotice(storage, payload, 0)
    const stale = await saveNotice(storage, payload, 0)
    expect(entries.size).toBe(2)
    const fresh = await saveNotice(storage, payload, NOTICE_MAX_AGE_MS + 1)
    expect(entries.size).toBe(1)
    expect(await takeNotice(storage, old, NOTICE_MAX_AGE_MS + 1)).toBeNull()
    expect(await takeNotice(storage, stale, NOTICE_MAX_AGE_MS + 1)).toBeNull()
    expect(await takeNotice(storage, fresh, NOTICE_MAX_AGE_MS + 2)).toEqual(payload)
  })

  it('drops an entry it cannot read and one that is a day old when read', async () => {
    const { storage, entries } = fakeStorage()
    entries.set('/__aviso/broken', 'not json')
    await saveNotice(storage, payload, 5)
    expect([...entries.keys()]).not.toContain('/__aviso/broken')

    const id = await saveNotice(storage, payload, 0)
    expect(await takeNotice(storage, id, NOTICE_MAX_AGE_MS + 1)).toBeNull()
    expect(entries.has('/__aviso/' + id)).toBe(false)
  })

  it('answers null when the id has nothing saved', async () => {
    const { storage } = fakeStorage()
    expect(await takeNotice(storage, 'A'.repeat(22))).toBeNull()
  })

  it('reads the same id once even when asked twice (the screen drawn twice), and nothing without a cache', async () => {
    const { storage } = fakeStorage()
    const id = await saveNotice(storage, payload)
    stubCaches(storage)
    try {
      const [a, b] = await Promise.all([takeNoticeOnce(id), takeNoticeOnce(id)])
      expect(a).toEqual(payload)
      expect(b).toEqual(payload)
    } finally {
      Reflect.deleteProperty(globalThis, 'caches')
    }
    expect(await takeNoticeOnce('B'.repeat(22))).toBeNull()
  })
})
