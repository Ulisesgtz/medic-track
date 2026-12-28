import { describe, expect, it } from 'vitest'
import { hasAnswered } from './queryView'

// specs/110: what counts as «this query already answered», for the sections of a screen that loads.
describe('hasAnswered', () => {
  const query = (over: Partial<{ data: unknown; isError: boolean; fetchStatus: string }>) => ({ data: undefined, isError: false, fetchStatus: 'fetching', ...over })

  it('with data or an error it answered; while asking it has not', () => {
    expect(hasAnswered(query({ data: [] }))).toBe(true)
    expect(hasAnswered(query({ isError: true, fetchStatus: 'idle' }))).toBe(true)
    expect(hasAnswered(query({}))).toBe(false)
  })

  it('paused without a connection counts: it is not coming', () => {
    expect(hasAnswered(query({ fetchStatus: 'paused' }))).toBe(true)
  })

  it('one that only waits to be asked (the session still loading) has not answered', () => {
    expect(hasAnswered(query({ fetchStatus: 'idle' }))).toBe(false)
  })
})
