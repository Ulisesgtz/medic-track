import { afterEach, describe, expect, it, vi } from 'vitest'
import { IllnessLogApiError, createEntry, deleteEntry, fetchIllnessChart, fetchIllnessLog, updateEntry } from './api'
import { bodyOf, callsOf, stubApi } from './illnessLog.test-utils'
import type { IllnessInput } from './types'

const input: IllnessInput = { recordedAt: '2026-12-03T09:10:00Z', utcOffsetMinutes: -360, temperature: 38.5, measureSite: 'axillary', symptomCodes: ['cough'], note: 'vomitó una vez', consultationId: null }

describe('illness log api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks the child’s and the person’s log, with only ids and the cursor in the address', async () => {
    const mock = stubApi({
      'GET /children/c1/illness-log': { body: { entries: [], nextCursor: null, total: 0 } },
      'GET /accounts/a1/illness-log': { body: { entries: [], nextCursor: null, total: 0 } },
    })
    await fetchIllnessLog('c1', {}, 'tok')
    await fetchIllnessLog({ kind: 'person', accountId: 'a1' }, { before: 'abc', limit: 3, consultationId: 'k1' }, null)
    expect(callsOf(mock)).toEqual(['GET /children/c1/illness-log', 'GET /accounts/a1/illness-log'])
    const url = String(mock.mock.calls[1][0])
    expect(url).toContain('?before=abc&limit=3&consultationId=k1')
    expect(String(mock.mock.calls[0][0])).not.toContain('?')
  })

  it('writes, corrects and deletes with the data in the body', async () => {
    const mock = stubApi({
      'POST /children/c1/illness-log': { status: 201, body: { id: 'e1' } },
      'PUT /children/c1/illness-log/e1': { body: { id: 'e1' } },
      'DELETE /children/c1/illness-log/e1': { status: 204 },
    })
    await createEntry('c1', input, 't')
    await updateEntry('c1', 'e1', { ...input, expectedVersion: 2 }, 't')
    await deleteEntry('c1', 'e1', 2, 't')
    expect(bodyOf(mock, 'POST /children/c1/illness-log')).toEqual(input)
    expect(bodyOf(mock, 'PUT /children/c1/illness-log/e1').expectedVersion).toBe(2)
    expect(bodyOf(mock, 'DELETE /children/c1/illness-log/e1')).toEqual({ expectedVersion: 2 })
    for (const call of mock.mock.calls) expect(String(call[0])).not.toContain('vomit')
  })

  it('asks the chart with the visible period', async () => {
    const mock = stubApi({ 'GET /children/c1/illness-log/chart': { body: { points: [], first: null, last: null } } })
    await fetchIllnessChart('c1', { from: '2026-12-01T00:00:00Z', to: '2026-12-04T00:00:00Z' }, 't')
    expect(String(mock.mock.calls[0][0])).toContain('from=2026-12-01T00%3A00%3A00Z')
    await fetchIllnessChart('c1', null, 't')
    expect(String(mock.mock.calls[1][0])).toMatch(/illness-log\/chart$/)
  })

  it('names each failure', async () => {
    const cases: [number, unknown, string][] = [
      [403, { error: 'illness_log_forbidden' }, 'forbidden'],
      [404, { error: 'not_found' }, 'not_found'],
      [400, { error: 'validation_error', details: [{ field: 'note', message: 'too_long' }] }, 'validation_error'],
      [409, { error: 'illness_log_conflict', currentVersion: 4 }, 'conflict'],
      [422, { error: 'freemium_consultation_limit_exceeded' }, 'plan_required'],
      [422, { error: 'illness_log_limit_exceeded' }, 'limit'],
      [500, { error: 'internal_error' }, 'unknown'],
    ]
    for (const [status, body, kind] of cases) {
      stubApi({ 'POST /children/c1/illness-log': { status, body } })
      const error = (await createEntry('c1', input, 't').catch((e) => e)) as IllnessLogApiError
      expect(error).toBeInstanceOf(IllnessLogApiError)
      expect(error.kind).toBe(kind)
      if (kind === 'conflict') expect(error.currentVersion).toBe(4)
      if (kind === 'validation_error') expect(error.details).toHaveLength(1)
    }
  })

  it('survives an answer that is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject(new Error('no json')) }))
    const error = (await createEntry('c1', input, 't').catch((e) => e)) as IllnessLogApiError
    expect(error.kind).toBe('unknown')
  })
})
