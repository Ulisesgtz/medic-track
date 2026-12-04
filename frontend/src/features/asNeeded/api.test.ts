import { afterEach, describe, expect, it, vi } from 'vitest'
import { AsNeededApiError, deleteGiven, fetchAsNeeded, recordGiven, updateGiven } from './api'

const input = { givenAt: '2026-12-03T09:10:00.000Z', note: 'medio sobre', utcOffsetMinutes: -360 }
const dose = { id: 'g1', givenAt: input.givenAt, note: 'medio sobre', recordedByName: 'Luis', canEdit: true, mine: true, updatedAt: null }

function answer(status: number, body: unknown = {}) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe('the given-dose api (specs/095)', () => {
  it('registers with the note and the zone in the body and nothing of them in the address', async () => {
    const fetchMock = answer(201, dose)

    expect(await recordGiven('c1', 'm1', input, 'tok')).toEqual(dose)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/consultations\/c1\/medications\/m1\/given$/)
    expect(url).not.toContain('sobre')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(input)
    expect(init.headers.Authorization).toBe('Bearer tok')
  })

  it('corrects with a PATCH to the dose and deletes without a body', async () => {
    const patch = answer(200, dose)
    await updateGiven('c1', 'm1', 'g1', input, null)
    expect(patch.mock.calls[0][0]).toMatch(/\/given\/g1$/)
    expect(patch.mock.calls[0][1].method).toBe('PATCH')

    const del = answer(204)
    await expect(deleteGiven('c1', 'm1', 'g1', null)).resolves.toBeUndefined()
    expect(del.mock.calls[0][1].method).toBe('DELETE')
    expect(del.mock.calls[0][1].body).toBeUndefined()
  })

  it.each([
    [400, { details: [{ field: 'givenAt', message: 'future' }] }, 'future'],
    [400, { details: [{ field: 'givenAt', message: 'before_consultation' }] }, 'before_consultation'],
    [400, { details: [{ field: 'givenAt', message: 'required' }] }, 'invalid_date'],
    [400, { details: [{ field: 'note', message: 'too_long' }] }, 'note_too_long'],
    [400, { details: [{ field: 'medicationId', message: 'not_as_needed' }] }, 'not_as_needed'],
    [400, { details: [{ field: 'medicationId', message: 'record_only' }] }, 'record_only'],
    [400, { details: [{ field: 'other', message: 'x' }] }, 'unknown'],
    [400, {}, 'unknown'],
    [403, {}, 'forbidden'],
    [404, {}, 'not_found'],
    [409, {}, 'medication_ended'],
    [422, {}, 'limit'],
    [500, {}, 'unknown'],
  ])('a %i answer %j is «%s»', async (status, body, kind) => {
    answer(status, body)

    const error = await recordGiven('c1', 'm1', input, null).catch((e) => e)

    expect(error).toBeInstanceOf(AsNeededApiError)
    expect(error.kind).toBe(kind)
  })

  it('an answer that is not JSON is still an error of ours', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => Promise.reject(new Error('no json')) }))

    await expect(deleteGiven('c1', 'm1', 'g1', null)).rejects.toMatchObject({ kind: 'unknown' })
  })

  it('reads the block of a child or of a person by the id only', async () => {
    const fetchMock = answer(200, { items: [{ medicationId: 'm1' }] })

    expect(await fetchAsNeeded('ch1', 'tok')).toEqual([{ medicationId: 'm1' }])
    await fetchAsNeeded({ kind: 'person', accountId: 'a1' }, null)

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/children\/ch1\/as-needed$/)
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/accounts\/a1\/as-needed$/)
    expect(fetchMock.mock.calls[0][1].method).toBe('GET')
    await expect(fetchAsNeeded('ch1', null).then(() => answer(403)).then(() => fetchAsNeeded('ch1', null))).rejects.toMatchObject({ kind: 'forbidden' })
  })
})
