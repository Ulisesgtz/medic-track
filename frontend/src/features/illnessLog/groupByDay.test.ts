import { describe, expect, it } from 'vitest'
import { dayLabel, dayMonth, entryDay, entryTime, groupByDay } from './groupByDay'
import type { IllnessEntry } from './types'

const e = (id: string, recordedAt: string, utcOffsetMinutes = -360): IllnessEntry => ({
  id, recordedAt, utcOffsetMinutes, temperature: null, measureSite: null, symptoms: [], note: 'x', consultation: null, createdByName: null,
  createdAt: recordedAt, correctedByName: null, correctedAt: null, version: 1, canEdit: false,
})

describe('groupByDay', () => {
  it('reads the day and the hour as the writer saw them', () => {
    const entry = e('a', '2026-12-03T09:10:00Z', -360)
    expect(entryDay(entry)).toBe('2026-12-03')
    expect(entryTime(entry)).toBe('03:10')
    const late = e('b', '2026-12-03T03:00:00Z', -360)
    expect(entryDay(late)).toBe('2026-12-02')
    expect(entryTime(late)).toBe('21:00')
  })

  it('names the days', () => {
    expect(dayLabel('2026-12-03', '2026-12-03')).toBe('Hoy')
    expect(dayLabel('2026-12-02', '2026-12-03')).toBe('Ayer')
    expect(dayLabel('2026-12-01', '2026-12-03')).toBe('Martes 1 dic')
    expect(dayLabel('2026-11-29', '2026-12-01')).toBe('Domingo 29 nov')
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Ayer')
    expect(dayMonth('2026-02-09')).toBe('9 feb')
  })

  it('groups the newest-first list by day keeping the order', () => {
    const groups = groupByDay([e('1', '2026-12-03T15:00:00Z'), e('2', '2026-12-03T09:10:00Z'), e('3', '2026-12-02T20:00:00Z'), e('4', '2026-11-30T20:00:00Z')], '2026-12-03')
    expect(groups.map((g) => [g.label, g.entries.map((x) => x.id)])).toEqual([
      ['Hoy', ['1', '2']],
      ['Ayer', ['3']],
      ['Lunes 30 nov', ['4']],
    ])
    expect(groupByDay([], '2026-12-03')).toEqual([])
  })
})
