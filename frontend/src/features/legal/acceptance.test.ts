import { describe, expect, it } from 'vitest'
import { buildAcceptance, firstMissing, isOutdated, NONE_CHECKED, splitLinks, versionKey } from './acceptance'
import { legalCurrent, sentAcceptance } from './legal.test-utils'

const all = { documents: true, healthData: true, declaration: true }

describe('acceptance', () => {
  it('builds what the server expects only with the three boxes', () => {
    expect(buildAcceptance(legalCurrent(), all)).toEqual(sentAcceptance())
    expect(buildAcceptance(legalCurrent(), { ...all, declaration: false })).toBeNull()
    expect(buildAcceptance(legalCurrent(), NONE_CHECKED)).toBeNull()
  })

  it('names the first box still missing, from the top', () => {
    expect(firstMissing(NONE_CHECKED)).toBe('documents')
    expect(firstMissing({ ...all, healthData: false })).toBe('healthData')
    expect(firstMissing(all)).toBeUndefined()
  })

  it('tells one set of versions from another', () => {
    expect(versionKey(legalCurrent('2026-12-28'))).not.toBe(versionKey(legalCurrent('2027-01-01')))
  })

  it('recognizes the outdated version answer', () => {
    expect(isOutdated({ kind: 'legal_version_outdated' })).toBe(true)
    expect(isOutdated({ kind: 'unknown' })).toBe(false)
    expect(isOutdated(null)).toBe(false)
  })

  it('splits the links to the documents out of a sentence, and leaves the rest as text', () => {
    expect(splitLinks('Leí los [Términos](/terminos) y [otra](https://x.test).')).toEqual([
      'Leí los ',
      { text: 'Términos', document: 'terms' },
      ' y [otra](https://x.test).',
    ])
    expect(splitLinks('[Aviso](/aviso-de-privacidad)')).toEqual([{ text: 'Aviso', document: 'privacy' }])
  })
})
