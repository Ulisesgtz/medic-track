import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCurrent, fetchDocument } from './api'
import { legalCurrent, legalDocument } from './legal.test-utils'

const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response

describe('legal api', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
  afterEach(() => vi.unstubAllGlobals())

  it('reads the current versions without a session header', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(legalCurrent()))
    await expect(fetchCurrent()).resolves.toEqual(legalCurrent())
    expect(vi.mocked(fetch).mock.calls[0]).toEqual([expect.stringMatching(/\/legal\/current$/)])
  })

  it('reads one document', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(legalDocument('privacy')))
    await expect(fetchDocument('privacy')).resolves.toEqual(legalDocument('privacy'))
    expect(vi.mocked(fetch).mock.calls[0]).toEqual([expect.stringMatching(/\/legal\/documents\/privacy$/)])
  })

  it('fails on an error answer (an API without these routes answers 404)', async () => {
    vi.mocked(fetch).mockResolvedValue(answer({}, false))
    await expect(fetchCurrent()).rejects.toThrow()
    await expect(fetchDocument('terms')).rejects.toThrow()
  })

  const { terms, privacy, consent } = legalCurrent()

  it.each([
    ['the Terms', { privacy, consent }],
    ['the notice', { terms, consent }],
    ['the boxes', { terms, privacy }],
    ['the text of the boxes', { terms, privacy, consent: { version: consent.version } }],
  ])('fails when the current versions come without %s', async (_, body) => {
    vi.mocked(fetch).mockResolvedValue(answer(body))
    await expect(fetchCurrent()).rejects.toThrow()
  })

  it('fails on an answer that does not have the shape', async () => {
    vi.mocked(fetch).mockResolvedValue(answer([]))
    await expect(fetchCurrent()).rejects.toThrow()
    await expect(fetchDocument('terms')).rejects.toThrow()
  })
})
