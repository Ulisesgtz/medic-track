import { afterEach, describe, expect, it, vi } from 'vitest'
import { DoctorsApiError, createDoctor, deleteDoctor, fetchDoctor, fetchDoctors, updateDoctor } from './api'
import { OfflineError } from '../../shared/offline/connectivity'

const input = { name: 'Dra. Laura Méndez', specialty: '', phones: [], place: '', address: '', mapsUrl: '', note: '' }

function stub(status: number, body?: unknown) {
  const mock = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', mock)
  return mock
}

async function failure(run: () => Promise<unknown>): Promise<DoctorsApiError> {
  try {
    await run()
  } catch (e) {
    return e as DoctorsApiError
  }
  throw new Error('did not fail')
}

describe('doctors api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads the list and the detail with the token and never puts a text in the address', async () => {
    const mock = stub(200, { doctors: [], canEdit: true })
    await fetchDoctors('owner-1', 'tok')
    await fetchDoctor('d1', 'tok')
    const urls = mock.mock.calls.map((c) => String(c[0]))
    expect(urls[0]).toMatch(/\/accounts\/owner-1\/doctors$/)
    expect(urls[1]).toMatch(/\/doctors\/d1$/)
    expect((mock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' })
  })

  it('sends the doctor in the body of POST and PUT, and DELETE answers 204', async () => {
    const mock = stub(201, { id: 'd1' })
    await createDoctor('owner-1', { ...input, linkConsultationIds: ['c1'] }, null)
    expect(mock.mock.calls[0][1]).toMatchObject({ method: 'POST' })
    expect(JSON.parse(String((mock.mock.calls[0][1] as RequestInit).body))).toMatchObject({ name: 'Dra. Laura Méndez', linkConsultationIds: ['c1'] })
    await updateDoctor('d1', input, null)
    expect(mock.mock.calls[1][1]).toMatchObject({ method: 'PUT' })
    stub(204)
    await expect(deleteDoctor('d1', null)).resolves.toBeUndefined()
  })

  it('tells the failures apart', async () => {
    stub(403, { message: 'no' })
    expect((await failure(() => fetchDoctors('o', null))).kind).toBe('forbidden')
    stub(404, {})
    expect((await failure(() => fetchDoctor('d', null))).kind).toBe('not_found')
    stub(400, { error: 'validation_error', details: [{ field: 'name', message: 'required' }] })
    const invalid = await failure(() => createDoctor('o', input, null))
    expect(invalid.kind).toBe('validation_error')
    expect(invalid.details).toEqual([{ field: 'name', message: 'required' }])
    stub(422, { error: 'doctor_limit_exceeded' })
    expect((await failure(() => createDoctor('o', input, null))).kind).toBe('limit')
    stub(500, { error: 'boom' })
    expect((await failure(() => createDoctor('o', input, null))).kind).toBe('unknown')
    stub(500, undefined)
    expect((await failure(() => deleteDoctor('d', null))).message).toBe('Unexpected error removing the doctor')
  })

  it('says «offline» when nothing leaves without a connection and rethrows any other failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new OfflineError()))
    expect((await failure(() => createDoctor('o', input, null))).kind).toBe('offline')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')))
    await expect(fetchDoctors('o', null)).rejects.toThrow('network')
  })
})
