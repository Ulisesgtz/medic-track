import { afterEach, describe, expect, it, vi } from 'vitest'
import { DoctorLinkError, createDoctorLink, errorFor, listDoctorLinks, revokeDoctorLink, viewDoctorLink } from './api'

const TOKEN = 'A'.repeat(43)

afterEach(() => vi.unstubAllGlobals())

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('createDoctorLink', () => {
  it('posts the form in the body with the session', async () => {
    const created = { link: { id: 'l1' }, token: TOKEN }
    const fetchMock = stubFetch(json(201, created))
    const out = await createDoctorLink('c1', { sections: ['record'], validity: '7d', note: 'Dra. López' }, 'jwt')
    expect(out).toEqual(created)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/children\/c1\/doctor-links$/)
    expect(url).not.toContain('López')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt')
    expect(JSON.parse(init.body as string)).toEqual({ sections: ['record'], validity: '7d', note: 'Dra. López' })
  })

  it('throws a typed error', async () => {
    stubFetch(json(409, { error: 'doctor_link_limit' }))
    await expect(createDoctorLink('c1', { sections: ['record'], validity: '7d', note: null }, 'jwt')).rejects.toMatchObject({ kind: 'limit' })
  })

  it('names every refusal', () => {
    expect(errorFor(400, {}).kind).toBe('invalid')
    expect(errorFor(409, { error: 'doctor_link_limit' }).kind).toBe('limit')
    expect(errorFor(409, { error: 'doctor_link_ended' }).kind).toBe('ended')
    expect(errorFor(422, { error: 'freemium_consultation_limit_exceeded', reason: 'doctor_link' }).kind).toBe('plan_required')
    expect(errorFor(422, { error: 'freemium_consultation_limit_exceeded', reason: 'family' }).kind).toBe('unknown')
    expect(errorFor(403, {}).kind).toBe('forbidden')
    expect(errorFor(404, {}).kind).toBe('not_found')
    expect(errorFor(500, { message: 'x' })).toBeInstanceOf(DoctorLinkError)
  })
})

describe('viewDoctorLink', () => {
  it('sends the token in the body, with no authorization and no address secret', async () => {
    const fetchMock = stubFetch(json(200, { child: { firstName: 'Mateo' }, sections: [] }))
    const result = await viewDoctorLink(TOKEN)
    expect(result.kind).toBe('ok')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/doctor-links\/view$/)
    expect(url).not.toContain(TOKEN)
    expect(init.method).toBe('POST')
    expect(init.cache).toBe('no-store')
    expect(JSON.parse(init.body as string)).toEqual({ token: TOKEN })
    expect(Object.keys(init.headers as object).map((k) => k.toLowerCase())).not.toContain('authorization')
  })

  it('maps the 404 to unavailable', async () => {
    stubFetch(json(404, { error: 'link_unavailable' }))
    expect(await viewDoctorLink(TOKEN)).toEqual({ kind: 'unavailable' })
  })

  it('maps a network failure, a server failure and a broken body to offline (try again)', async () => {
    stubFetch(new TypeError('network'))
    expect(await viewDoctorLink(TOKEN)).toEqual({ kind: 'offline' })
    stubFetch(json(500, {}))
    expect(await viewDoctorLink(TOKEN)).toEqual({ kind: 'offline' })
    stubFetch(new Response('no es json', { status: 200 }))
    expect(await viewDoctorLink(TOKEN)).toEqual({ kind: 'offline' })
  })
})

describe('listDoctorLinks and revokeDoctorLink', () => {
  it('lists with the session and nothing in the address but the child', async () => {
    const listing = { active: [], previous: [] }
    const fetchMock = stubFetch(json(200, listing))
    expect(await listDoctorLinks('c1', 'jwt')).toEqual(listing)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/children\/c1\/doctor-links$/)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt')
  })

  it('cuts a link and answers the link', async () => {
    const fetchMock = stubFetch(json(200, { link: { id: 'l1', revokedAt: '2026-12-10T00:00:00Z' } }))
    expect(await revokeDoctorLink('c1', 'l1', 'jwt')).toMatchObject({ id: 'l1' })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/children\/c1\/doctor-links\/l1\/revoke$/)
    expect(init.method).toBe('POST')
  })

  it('throws typed errors', async () => {
    stubFetch(json(403, {}))
    await expect(listDoctorLinks('c1', 'jwt')).rejects.toMatchObject({ kind: 'forbidden' })
    stubFetch(json(409, { error: 'doctor_link_ended' }))
    await expect(revokeDoctorLink('c1', 'l1', 'jwt')).rejects.toMatchObject({ kind: 'ended' })
  })
})
