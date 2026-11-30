import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchDoseState, markFromNotice, NoticeApiError } from './api'

const state = { status: 'due', kind: 'medication', scheduledAt: '2026-12-01T14:00:00Z', takenBy: null, mine: false }

afterEach(() => vi.unstubAllGlobals())

describe('the reminder token endpoints', () => {
  it('sends the token only in the body, never in the address', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => state })
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchDoseState('tok-1')).toEqual(state)
    expect(await markFromNotice('tok-2')).toEqual(state)

    const [[statusUrl, statusInit], [takenUrl, takenInit]] = fetchMock.mock.calls
    expect(statusUrl).toMatch(/\/reminders\/actions\/status$/)
    expect(takenUrl).toMatch(/\/reminders\/actions\/taken$/)
    expect(statusUrl).not.toContain('tok-1')
    expect(takenUrl).not.toContain('tok-2')
    expect(statusInit).toMatchObject({ method: 'POST', body: JSON.stringify({ token: 'tok-1' }) })
    expect(takenInit).toMatchObject({ method: 'POST', body: JSON.stringify({ token: 'tok-2' }) })
  })

  it.each([
    [403, 'expired'],
    [409, 'unavailable'],
    [500, 'unknown'],
    [400, 'unknown'],
  ])('tells %i apart as %s', async (status, kind) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) }))
    const error = await markFromNotice('t').catch((e) => e)
    expect(error).toBeInstanceOf(NoticeApiError)
    expect(error.kind).toBe(kind)
  })
})
