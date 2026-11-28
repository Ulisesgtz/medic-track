import { describe, expect, it } from 'vitest'
import { allRange, chartName, hasEarlier, pointReading, periodRange, rangeText, rangeOf, selectedIndex, tempAxis, timeTicks, toRequest } from './chartLogic'
import type { ChartPoint } from './types'

// specs/082 US2: the chart's pure part. Everything is in the device's own time zone (the suite runs in Mexico City's).
const now = new Date(2026, 11, 3, 15, 0) // 3 dic 2026, 15:00 local

const point = (over: Partial<ChartPoint> = {}): ChartPoint => ({
  id: 'p1',
  recordedAt: '2026-12-03T09:10:00Z',
  utcOffsetMinutes: -360,
  temperature: 38.5,
  measureSite: 'axillary',
  ...over,
})

describe('periodRange', () => {
  it('ends at the end of today and goes back whole local days', () => {
    const r = periodRange('3d', 0, now)!
    expect(r.from).toEqual(new Date(2026, 11, 1, 0, 0))
    expect(r.to).toEqual(new Date(2026, 11, 4, 0, 0))
  })

  it('moves back a whole period at a time', () => {
    const r = periodRange('7d', 1, now)!
    expect(r.from).toEqual(new Date(2026, 10, 20, 0, 0))
    expect(r.to).toEqual(new Date(2026, 10, 27, 0, 0))
  })

  it('has 30 days and no range for «Todo»', () => {
    const r = periodRange('30d', 0, now)!
    expect(r.to.getTime() - r.from.getTime()).toBeGreaterThan(29 * 86_400_000)
    expect(periodRange('all', 0, now)).toBeNull()
  })
})

describe('rangeText', () => {
  it('writes the days the period covers, the last one included', () => {
    expect(rangeText(new Date(2026, 11, 1), new Date(2026, 11, 4))).toBe('1 – 3 dic')
  })

  it('names both months when they differ', () => {
    expect(rangeText(new Date(2026, 10, 28), new Date(2026, 11, 4))).toBe('28 nov – 3 dic')
  })

  it('says the day alone for one day', () => {
    expect(rangeText(new Date(2026, 11, 3), new Date(2026, 11, 4))).toBe('3 dic')
  })
})

describe('allRange', () => {
  it('goes from the first temperature’s day to the end of the last one’s', () => {
    const r = allRange('2026-12-01T10:00:00Z', '2026-12-03T10:00:00Z')
    expect(r.from).toEqual(new Date(2026, 11, 1, 0, 0))
    expect(r.to).toEqual(new Date(2026, 11, 4, 0, 0))
  })

  it('is one day when there is only one temperature', () => {
    const r = allRange('2026-12-03T10:00:00Z', '2026-12-03T10:00:00Z')
    expect(r.to.getTime() - r.from.getTime()).toBe(86_400_000)
  })
})

describe('hasEarlier', () => {
  it('is true only when the first temperature is before the period', () => {
    expect(hasEarlier('2026-11-30T10:00:00Z', new Date(2026, 11, 1))).toBe(true)
    expect(hasEarlier('2026-12-02T10:00:00Z', new Date(2026, 11, 1))).toBe(false)
    expect(hasEarlier(null, new Date(2026, 11, 1))).toBe(false)
  })
})

describe('toRequest', () => {
  it('sends the instants of the period, or nothing for «Todo»', () => {
    const r = periodRange('3d', 0, now)!
    expect(toRequest(r)).toEqual({ from: r.from.toISOString(), to: r.to.toISOString() })
    expect(toRequest(null)).toBeNull()
  })
})

describe('tempAxis', () => {
  it('fits what was written, half a degree beyond each end, with whole-degree marks', () => {
    const a = tempAxis([37.2, 38.6])
    expect(a.min).toBeCloseTo(36.7)
    expect(a.max).toBeCloseTo(39.1)
    expect(a.ticks).toEqual([37, 38, 39])
  })

  it('gives a single value a degree of room', () => {
    const a = tempAxis([38.5])
    expect(a.max - a.min).toBeCloseTo(1)
    expect(a.ticks).toEqual([38, 39])
  })

  it('thins the marks when the span is wide, always the same step', () => {
    const a = tempAxis([30, 41])
    expect(a.ticks.length).toBeLessThanOrEqual(7)
    const steps = a.ticks.slice(1).map((t, i) => t - a.ticks[i])
    expect(new Set(steps).size).toBe(1)
  })

  it('has a neutral axis with nothing written', () => {
    const a = tempAxis([])
    expect(a.max).toBeGreaterThan(a.min)
  })
})

describe('timeTicks', () => {
  it('marks every day and, for three days on the web, the 6, 12 and 18 hours', () => {
    const r = periodRange('3d', 0, now)!
    const ticks = timeTicks(r.from, r.to, '3d', true)
    expect(ticks.filter((t) => t.day).map((t) => t.label)).toEqual(['1 dic', '2 dic', '3 dic'])
    expect(ticks.filter((t) => !t.day).map((t) => t.label)).toEqual(['6:00', '12:00', '18:00', '6:00', '12:00', '18:00', '6:00', '12:00', '18:00'])
  })

  it('on the phone, three days are only the dates of each day (the hours would overlap at 390 px)', () => {
    const r = periodRange('3d', 0, now)!
    const ticks = timeTicks(r.from, r.to, '3d', false)
    expect(ticks.map((t) => t.label)).toEqual(['1 dic', '2 dic', '3 dic'])
    expect(ticks.every((t) => t.day)).toBe(true)
  })

  it('marks every day for seven and fewer for thirty, no hours', () => {
    const seven = periodRange('7d', 0, now)!
    expect(timeTicks(seven.from, seven.to, '7d', true)).toHaveLength(7)
    const thirty = periodRange('30d', 0, now)!
    const t30 = timeTicks(thirty.from, thirty.to, '30d', false)
    expect(t30.length).toBeLessThan(10)
    expect(t30.every((t) => t.day)).toBe(true)
  })

  it('spreads «Todo» over a few dated marks', () => {
    const r = allRange('2026-10-01T10:00:00Z', '2026-12-03T10:00:00Z')
    const ticks = timeTicks(r.from, r.to, 'all', false)
    expect(ticks.length).toBeGreaterThanOrEqual(2)
    expect(ticks.length).toBeLessThanOrEqual(7)
  })
})

describe('pointReading and chartName', () => {
  it('reads a point the way it was written, in its writer’s hour', () => {
    expect(pointReading(point())).toBe('3 dic · 03:10 · 38.5 °C · Axilar')
    expect(pointReading(point({ measureSite: null }))).toBe('3 dic · 03:10 · 38.5 °C')
  })

  it('names the chart by how many temperatures and which days, nothing more', () => {
    expect(chartName(3, new Date(2026, 11, 1), new Date(2026, 11, 4))).toBe('Gráfica de temperaturas anotadas: 3 del 1 – 3 dic. Las mismas anotaciones están en la lista.')
    expect(chartName(1, new Date(2026, 11, 3), new Date(2026, 11, 4))).toBe('Gráfica de temperaturas anotadas: 1 del 3 dic. Las mismas anotaciones están en la lista.')
  })
})

describe('selectedIndex', () => {
  const pts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('is the chosen point while it is there', () => {
    expect(selectedIndex(pts, 'a')).toBe(0)
    expect(selectedIndex(pts, 'b')).toBe(1)
  })

  it('is the latest when nothing is chosen or the chosen one left', () => {
    expect(selectedIndex(pts, null)).toBe(2)
    expect(selectedIndex(pts, 'gone')).toBe(2)
  })

  it('is nothing without points', () => {
    expect(selectedIndex([], null)).toBeNull()
    expect(selectedIndex([], 'a')).toBeNull()
  })
})

describe('rangeOf', () => {
  it('is the period when there is one', () => {
    const period = periodRange('3d', 0, now)!
    expect(rangeOf(period, '2026-11-01T10:00:00Z', '2026-12-02T10:00:00Z')).toBe(period)
  })

  it('goes from the first to the last temperature for «Todo»', () => {
    expect(rangeOf(null, '2026-11-01T18:00:00Z', '2026-12-02T18:00:00Z')).toEqual(allRange('2026-11-01T18:00:00Z', '2026-12-02T18:00:00Z'))
  })

  it('is nothing without temperatures', () => {
    expect(rangeOf(null, null, null)).toBeNull()
    expect(rangeOf(null, '2026-11-01T18:00:00Z', null)).toBeNull()
    expect(rangeOf(null, null, '2026-11-01T18:00:00Z')).toBeNull()
  })
})
