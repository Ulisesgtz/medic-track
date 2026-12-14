import { describe, it, expect } from 'vitest'
import { contrastRatio } from './contrast'

describe('contrastRatio', () => {
  it('black on white is 21', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 2)
  })
  it('is symmetric', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2)
  })
  it('same color is 1', () => {
    expect(contrastRatio('#0e7490', '#0e7490')).toBeCloseTo(1, 5)
  })
  it('white on the confirmed green is about 5.48', () => {
    expect(contrastRatio('#ffffff', '#047857')).toBeCloseTo(5.48, 2)
  })
  it('the dark ink on the dark surface is about 12.82', () => {
    expect(contrastRatio('#e6f6f8', '#0a2f37')).toBeCloseTo(12.82, 2)
  })
  it('accepts upper case hex', () => {
    expect(contrastRatio('#FFFFFF', '#047857')).toBeCloseTo(5.48, 2)
  })
  it('rejects anything that is not a 6-digit hex', () => {
    expect(() => contrastRatio('#fff', '#000000')).toThrow()
    expect(() => contrastRatio('white', '#000000')).toThrow()
    expect(() => contrastRatio('#ffffffff', '#000000')).toThrow()
    expect(() => contrastRatio('x#ffffff', '#000000')).toThrow()
  })
})
