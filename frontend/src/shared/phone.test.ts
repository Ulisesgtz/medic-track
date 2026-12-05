import { describe, expect, it } from 'vitest'
import { telHref } from './phone'

describe('telHref', () => {
  it('keeps digits and a leading +', () => {
    expect(telHref('+52 (33) 1234-5678')).toBe('tel:+523312345678')
    expect(telHref('33 1234 5678')).toBe('tel:3312345678')
  })

  it('is null when there is nothing to dial', () => {
    expect(telHref('  ')).toBeNull()
    expect(telHref('abc')).toBeNull()
    expect(telHref(null)).toBeNull()
    expect(telHref(undefined)).toBeNull()
  })
})
