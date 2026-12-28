import { describe, expect, it } from 'vitest'
import { isExpired, isGoneError, OFFLINE_MAX_AGE_MS, PERSISTED_ROOTS, shouldPersist, stripForStorage } from './persistPolicy'

describe('shouldPersist', () => {
  it.each([
    [['accounts', 'me']],
    [['overview', 'c1', '2026-11-11T06:00:00.000Z']],
    [['consultations', 'c1']],
    [['consultation', 'k1']],
    [['routines', 'c1', 'supplement', 'x']],
    [['routine', 'r1', 'x']],
    [['appointments', 'child', 'c1']],
    [['cabinet', 'a1']],
    [['cabinet-item', 'i1']],
    [['doctors', 'a1']],
    [['doctor', 'd1']],
    [['vaccinations', 'c1']],
    [['vaccine-photos', 'c1']],
    [['family']],
    [['as-needed', 'c1']],
    [['as-needed', 'person:a1']],
    [['illness-log', 'c1', 'list', 'all']],
    [['illness-log', 'person:a1', 'recent', 3]],
    [['child-device', 'overview', 'c1', 'x']],
    [['catalog', 'countries']],
    [['legal', 'current']],
    [['legal', 'document', 'terms']],
    [['catalog', 'activity-types']],
  ])('keeps %j', (key) => {
    expect(shouldPersist(key, 'success')).toBe(true)
  })

  it.each([
    [['cabinet-photo', 'i1']],
    [['vaccine-photos', 'c1', 'p1']],
    [['history', 'c1', {}]],
    [['history-options', 'c1']],
    [['growth', 'c1']],
    [['growth-chart', 'c1']],
    [['illness-log', 'c1', 'chart', 'all', 'all']],
    [['subscription', 'a1']],
    [['reminders', 'config']],
    [['device-links', 'c1']],
    [['invitation-preview']],
    [['something-new']],
    [[42]],
  ])('never keeps %j', (key) => {
    expect(shouldPersist(key, 'success')).toBe(false)
  })

  it('keeps only answers that arrived', () => {
    expect(shouldPersist(['consultation', 'k1'], 'error')).toBe(false)
    expect(shouldPersist(['consultation', 'k1'], 'pending')).toBe(false)
  })
})

describe('stripForStorage', () => {
  it('empties the prescription and says there was one', () => {
    const kept = stripForStorage({ id: 'k1', doctorName: 'Dra. Cázares', photoBase64: 'AAAA', medications: [{ name: 'Amoxicilina' }] })
    expect(kept).toEqual({ id: 'k1', doctorName: 'Dra. Cázares', photoBase64: '', photoOmitted: true, medications: [{ name: 'Amoxicilina' }] })
  })

  it('does not invent a photo where there was none', () => {
    expect(stripForStorage({ photoBase64: '' })).toEqual({ photoBase64: '' })
  })

  it('drops any image, however deep', () => {
    const kept = JSON.stringify(stripForStorage({ items: [{ name: 'x', picture: 'data:image/png;base64,AAA', nested: { src: 'data:image/jpeg;base64,BBB' } }] }))
    expect(kept).not.toContain('data:image')
    expect(kept).toContain('"name":"x"')
  })

  it('leaves the rest as the server sent it', () => {
    expect(stripForStorage([1, 'a', null, true])).toEqual([1, 'a', null, true])
    expect(stripForStorage('texto')).toBe('texto')
  })
})

describe('the documents (specs/103, D10)', () => {
  it('keeps the list and the detail, under the documents root', () => {
    expect(shouldPersist(['documents', 'child-1', 'list'], 'success')).toBe(true)
    expect(shouldPersist(['documents', 'child-1', 'one', 'd1'], 'success')).toBe(true)
  })

  it('never keeps the address of a link, only its name and its real domain', () => {
    const kept = stripForStorage({
      id: 'd1',
      title: 'Hemograma',
      files: [{ id: 'f1', name: 'a.pdf' }],
      links: [{ id: 'l1', url: 'https://lab.example/visor?id=SECRETO', host: 'lab.example', name: 'Visor' }],
    })
    expect(JSON.stringify(kept)).not.toContain('SECRETO')
    expect(kept).toEqual({
      id: 'd1',
      title: 'Hemograma',
      files: [{ id: 'f1', name: 'a.pdf' }],
      links: [{ id: 'l1', url: '', host: 'lab.example', name: 'Visor' }],
    })
  })

  it('leaves other answers that have a url alone', () => {
    expect(stripForStorage({ url: 'https://x.example' })).toEqual({ url: 'https://x.example' })
  })
})

// specs/105 (D9, D10): what a doctor's link shows and the family's list of links are never kept on a phone.
describe('the doctor link', () => {
  it('is never persisted', () => {
    expect(shouldPersist(['doctor-link-view', 'any'], 'success')).toBe(false)
    expect(shouldPersist(['doctor-links', 'c1'], 'success')).toBe(false)
    expect(PERSISTED_ROOTS.has('doctor-link-view')).toBe(false)
    expect(PERSISTED_ROOTS.has('doctor-links')).toBe(false)
  })
})

describe('isExpired', () => {
  it('counts 7 days for each answer', () => {
    const now = Date.UTC(2026, 10, 11)
    expect(isExpired(now - OFFLINE_MAX_AGE_MS, now)).toBe(false)
    expect(isExpired(now - OFFLINE_MAX_AGE_MS - 1, now)).toBe(true)
    expect(isExpired(now - 24 * 60 * 60 * 1000, now)).toBe(false)
  })
})

describe('isGoneError', () => {
  it('takes the access the server no longer gives', () => {
    expect(isGoneError({ kind: 'forbidden' })).toBe(true)
    expect(isGoneError({ kind: 'no_access' })).toBe(true)
    expect(isGoneError({ kind: 'consultation_not_found' })).toBe(true)
    expect(isGoneError({ kind: 'not_found' })).toBe(true)
  })

  it('leaves anything else alone', () => {
    expect(isGoneError({ kind: 'network' })).toBe(false)
    expect(isGoneError(new TypeError('Failed to fetch'))).toBe(false)
    expect(isGoneError(null)).toBe(false)
  })
})
