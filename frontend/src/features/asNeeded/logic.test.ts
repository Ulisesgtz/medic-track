import { describe, expect, it } from 'vitest'
import { dayLabel, defaultGivenAt, givenAtOf, givenWhen, groupByDay, lastLine, localDay, recentByOther } from './logic'
import type { GivenDose } from './types'

const NOW = new Date(2026, 11, 3, 9, 30)
const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min).toISOString()

function dose(givenAt: string, by: string | null = 'Luis', id = givenAt): GivenDose {
  return { id, givenAt, note: null, recordedByName: by, canEdit: true, mine: false, updatedAt: null }
}

describe('dayLabel / givenWhen / lastLine', () => {
  it('names today, yesterday and older days without the year', () => {
    expect(dayLabel(at(2026, 12, 3, 3, 10), NOW)).toBe('Hoy')
    expect(dayLabel(at(2026, 12, 2, 22, 40), NOW)).toBe('Ayer')
    expect(dayLabel(at(2026, 12, 1, 18, 5), NOW)).toBe('1 dic')
    expect(localDay(NOW)).toBe('2026-12-03')
  })

  it('says when and by whom, and drops the name when the account is gone', () => {
    expect(givenWhen(dose(at(2026, 12, 3, 3, 10)), NOW)).toBe('hoy 03:10 · por Luis')
    expect(givenWhen(dose(at(2026, 12, 2, 22, 40), null), NOW)).toBe('ayer 22:40')
    expect(givenWhen(dose(at(2026, 12, 1, 18, 5), 'Ana'), NOW)).toBe('1 dic 18:05 · por Ana')
  })

  it('has a line for a medication never given', () => {
    expect(lastLine({ last: dose(at(2026, 12, 3, 3, 10)) }, NOW)).toBe('Última: hoy 03:10 · por Luis')
    expect(lastLine({ last: null }, NOW)).toBe('Aún no hay tomas registradas.')
    expect(lastLine(null, NOW)).toBe('Aún no hay tomas registradas.')
  })
})

describe('groupByDay', () => {
  it('groups the most recent first by local day', () => {
    const doses = [dose(at(2026, 12, 3, 8, 0)), dose(at(2026, 12, 3, 3, 10)), dose(at(2026, 12, 2, 22, 40)), dose(at(2026, 12, 1, 18, 5))]
    const groups = groupByDay(doses, NOW)
    expect(groups.map((g) => [g.label, g.doses.length])).toEqual([['Hoy', 2], ['Ayer', 1], ['1 dic', 1]])
  })

  it('does not merge two different days that read the same label', () => {
    const doses = [dose(at(2026, 11, 1, 8, 0)), dose(at(2025, 11, 1, 8, 0))]
    expect(groupByDay(doses, NOW)).toHaveLength(2)
  })

  it('is empty for nothing', () => {
    expect(groupByDay([], NOW)).toEqual([])
  })
})

describe('recentByOther', () => {
  it('returns the last dose when somebody else registered it less than 10 minutes ago', () => {
    const last = dose(at(2026, 12, 3, 9, 25), 'Luis')
    expect(recentByOther({ last }, NOW)).toBe(last)
  })

  it('is null for your own, for an older one, for none and for an anonymous one', () => {
    expect(recentByOther({ last: { ...dose(at(2026, 12, 3, 9, 25), 'Luis'), mine: true } }, NOW)).toBeNull()
    expect(recentByOther({ last: dose(at(2026, 12, 3, 9, 20), 'Luis') }, NOW)).toBeNull()
    expect(recentByOther({ last: dose(at(2026, 12, 3, 9, 45), 'Luis') }, NOW)).toBeNull()
    expect(recentByOther({ last: null }, NOW)).toBeNull()
    expect(recentByOther(null, NOW)).toBeNull()
    expect(recentByOther({ last: dose(at(2026, 12, 3, 9, 25), null) }, NOW)).toBeNull()
  })
})

describe('defaultGivenAt / givenAtOf', () => {
  it('starts with now in the device zone', () => {
    expect(defaultGivenAt(NOW)).toEqual({ date: '2026-12-03', time: '09:30' })
  })

  it('builds the instant of a local date and hour and refuses what is not one', () => {
    expect(givenAtOf('2026-12-03', '03:10')?.getTime()).toBe(new Date(2026, 11, 3, 3, 10).getTime())
    expect(givenAtOf('', '03:10')).toBeNull()
    expect(givenAtOf('2026-12-03', '')).toBeNull()
    expect(givenAtOf('2026-02-31', '03:10')).toBeNull()
    expect(givenAtOf('2026-12-03', '25:00')).toBeNull()
  })

  it('refuses an hour that does not exist (the clocks jump forward) and keeps the ones around it', () => {
    const previous = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      expect(givenAtOf('2026-03-08', '02:30')).toBeNull()
      expect(givenAtOf('2026-03-08', '03:30')?.getHours()).toBe(3)
      expect(givenAtOf('2026-03-08', '01:30')?.getHours()).toBe(1)
    } finally {
      if (previous === undefined) delete process.env.TZ
      else process.env.TZ = previous
    }
  })
})
