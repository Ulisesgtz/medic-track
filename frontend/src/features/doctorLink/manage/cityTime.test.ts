import { describe, expect, it } from 'vitest'
import { cityDay, cityDayTime } from './cityTime'

describe('cityTime', () => {
  it('reads an instant in Mexico City, whatever zone the phone is set to', () => {
    // 23:40 UTC is 17:40 in Mexico City (UTC-6 in December).
    expect(cityDayTime('2026-12-10T23:40:00Z')).toBe('10 dic, 17:40')
    // Early in the UTC day it is still the evening before in Mexico City: the day moves back too.
    expect(cityDayTime('2026-12-10T05:30:00Z')).toBe('09 dic, 23:30')
    expect(cityDay('2026-12-10T05:30:00Z')).toBe('09 dic')
  })

  it('writes midnight as 00:00 and every month by its name', () => {
    expect(cityDayTime('2026-01-15T06:00:00Z')).toBe('15 ene, 00:00')
    expect(cityDay('2026-07-04T18:00:00Z')).toBe('04 jul')
  })
})
