import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  dayKey,
  shiftDay,
  shortDay,
  weekDays,
  weekStart,
  dosesOfDay,
  firstDoseDay,
  MAX_EXTENSION_DOSES,
  parseDoses,
  initialDay,
  marksOn,
  medBg,
  medBorder,
  slotsOn,
  medicationRange,
  monthGrid,
  monthOfDay,
  monthsOf,
  numbered,
  treatmentSpan,
  labelsOn,
  rowLabelCount,
  pillHeight,
  labelText,
  labelBackground,
  dayName,
  weekdayShortDay,
  selectedDayRows,
} from './treatmentDays'
import type { Medication } from './types'

beforeEach(() => vi.stubEnv('TZ', 'America/Mexico_City'))
afterEach(() => vi.unstubAllEnvs())

// Local (Mexico City, UTC-6 all year since 2022) times as instants.
const at = (day: string, time: string) => new Date(`${day}T${time}:00-06:00`).toISOString()

function med(name: string, times: [string, string][], endedAt: string | null = null): Medication {
  return {
    id: name,
    name,
    frequencyHours: 8,
    durationDays: 1,
    startTime: null,
    endedAt,
    extendableDoses: 0,
    extensions: [],
    // The server cancels the unmarked doses that come after the end; the fixtures say it the same way.
    doses: times.map(([day, time], i) => ({
      id: `${name}-${i}`,
      scheduledAt: at(day, time),
      taken: false,
      status: endedAt && new Date(at(day, time)) > new Date(endedAt) ? ('canceled' as const) : ('pending' as const),
    })),
  }
}

describe('dayKey (specs/019)', () => {
  it('reads the local day, not the UTC one', () => {
    // 22:00 in Mexico City is already the next day in UTC.
    expect(dayKey('2026-10-01T04:00:00Z')).toBe('2026-09-30')
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('medicationRange', () => {
  it('goes from the first to the last day of its doses (specs/020: the start and the end)', () => {
    const m = med('A', [['2026-09-30', '08:00'], ['2026-10-02', '16:00'], ['2026-10-01', '08:00']])
    expect(medicationRange(m)).toEqual({ start: '2026-09-30', end: '2026-10-02' })
  })

  it('marks only the days it has doses to take: a day in between with none (every 48 h) has no mark', () => {
    const meds = numbered([med('A', [['2026-09-30', '08:00'], ['2026-10-02', '08:00']])])
    expect(marksOn('2026-09-30', meds)).toEqual([{ number: 1, role: 'start', taken: false }])
    expect(marksOn('2026-10-01', meds)).toEqual([])
    expect(marksOn('2026-10-02', meds)).toEqual([{ number: 1, role: 'end', taken: false }])
  })

  it('ends on the last day with a dose that was not canceled when the treatment was ended early', () => {
    const m = med('A', [['2026-09-30', '08:00'], ['2026-10-01', '08:00'], ['2026-10-03', '08:00']], at('2026-10-01', '09:00'))
    expect(medicationRange(m)).toEqual({ start: '2026-09-30', end: '2026-10-01' })
  })

  it('spec 104 (R2): an end before the first dose of its day still ends on the day it was ended', () => {
    const m = med('A', [['2026-09-30', '08:00'], ['2026-10-01', '16:00']], at('2026-10-01', '09:00'))
    expect(medicationRange(m)).toEqual({ start: '2026-09-30', end: '2026-10-01' })
    expect(numbered([m])[0].range).toEqual({ start: '2026-09-30', end: '2026-10-01' })
  })

  it('an end after the last dose does not stretch it, and ending after the last day keeps it', () => {
    expect(medicationRange(med('A', [['2026-09-30', '08:00']], at('2026-10-05', '09:00')))).toEqual({ start: '2026-09-30', end: '2026-09-30' })
    expect(medicationRange(med('B', [['2026-09-30', '08:00'], ['2026-10-02', '08:00']], at('2026-10-02', '09:00')))).toEqual({
      start: '2026-09-30',
      end: '2026-10-02',
    })
  })

  it('a dose the parent marked after the end still counts: it was taken', () => {
    const m = med('A', [['2026-09-30', '08:00'], ['2026-10-03', '08:00']], at('2026-10-01', '09:00'))
    m.doses[1] = { ...m.doses[1], taken: true, status: 'taken' }
    expect(medicationRange(m)).toEqual({ start: '2026-09-30', end: '2026-10-03' })
  })

  it('doses added by an extension (specs/020) move the end', () => {
    const m = med('A', [['2026-09-30', '08:00'], ['2026-10-01', '08:00']])
    const before = medicationRange(m)
    m.doses.push({ id: 'added-1', scheduledAt: at('2026-10-03', '08:00'), taken: false, status: 'pending' })
    expect(before).toEqual({ start: '2026-09-30', end: '2026-10-01' })
    expect(medicationRange(m)).toEqual({ start: '2026-09-30', end: '2026-10-03' })
  })

  it('has none when it was ended before its first day, or has no doses', () => {
    expect(medicationRange(med('A', [['2026-10-05', '08:00']], at('2026-10-01', '09:00')))).toBeNull()
    expect(medicationRange(med('B', []))).toBeNull()
  })
})

describe('the dots of the design (specs/022)', () => {
  const given = (m: Medication, indexes: number[]): Medication => ({
    ...m,
    doses: m.doses.map((d, i) => (indexes.includes(i) ? { ...d, taken: true, status: 'taken' as const } : d)),
  })

  it('a dot is filled only when every dose of that day was given', () => {
    const twice = med('Amoxicilina', [['2026-09-30', '08:00'], ['2026-09-30', '16:00'], ['2026-10-01', '08:00']])
    expect(marksOn('2026-09-30', numbered([given(twice, [0, 1])]))[0].taken).toBe(true)
    expect(marksOn('2026-09-30', numbered([given(twice, [0])]))[0].taken).toBe(false)
    expect(marksOn('2026-10-01', numbered([given(twice, [0, 1])]))[0].taken).toBe(false)
    expect(marksOn('2026-10-01', numbered([given(twice, [2])]))[0].taken).toBe(true)
  })

  it('the canceled doses of an ended treatment do not count for the dot', () => {
    const ended = med('Amoxicilina', [['2026-09-30', '08:00'], ['2026-10-01', '08:00']], at('2026-09-30', '09:00'))
    expect(ended.doses[1].status).toBe('canceled')
    expect(marksOn('2026-09-30', numbered([given(ended, [0])]))[0].taken).toBe(true)
    expect(marksOn('2026-10-01', numbered([ended]))).toEqual([])
  })

  it('has one slot per medication, in order, null where it has no dose that day', () => {
    const meds = numbered([
      med('A', [['2026-09-30', '08:00']]),
      med('B', [['2026-10-02', '08:00']]),
      med('C', [['2026-09-30', '09:00']]),
    ])
    const slots = slotsOn('2026-09-30', meds)
    expect(slots.map((s) => s?.number ?? null)).toEqual([1, null, 3])
    expect(slotsOn('2026-10-05', meds)).toEqual([null, null, null])
  })

  it('has a border class per color, repeating from the seventh', () => {
    expect(medBorder(1)).toBe('border-med-1')
    expect(medBorder(6)).toBe('border-med-6')
    expect(medBorder(7)).toBe('border-med-1')
  })
})

describe('marks, colors and numbering', () => {
  const meds = numbered([
    med('Amoxicilina', [['2026-09-30', '08:00'], ['2026-10-06', '08:00']]),
    med('Paracetamol', [['2026-09-30', '08:00'], ['2026-10-02', '08:00']]),
  ])

  it('numbers by the place in the consultation', () => {
    expect(meds.map((m) => m.number)).toEqual([1, 2])
  })

  it('a day carries the mark of every medication that has doses that day, with its role, none outside', () => {
    // Amoxicilina has doses on Sep 30, Oct 3 and Oct 6; Paracetamol on Sep 30 and Oct 2.
    const every = numbered([
      med('Amoxicilina', [['2026-09-30', '08:00'], ['2026-10-01', '08:00'], ['2026-10-02', '08:00'], ['2026-10-06', '08:00']]),
      med('Paracetamol', [['2026-09-30', '08:00'], ['2026-10-02', '08:00']]),
    ])
    expect(marksOn('2026-09-30', every)).toEqual([{ number: 1, role: 'start', taken: false }, { number: 2, role: 'start', taken: false }])
    expect(marksOn('2026-10-01', every)).toEqual([{ number: 1, role: 'mid', taken: false }])
    expect(marksOn('2026-10-02', every)).toEqual([{ number: 1, role: 'mid', taken: false }, { number: 2, role: 'end', taken: false }])
    expect(marksOn('2026-10-06', every)).toEqual([{ number: 1, role: 'end', taken: false }])
    expect(marksOn('2026-10-07', every)).toEqual([])
    expect(marksOn('2026-09-29', every)).toEqual([])
    // A treatment of one day starts and ends that day.
    expect(marksOn('2026-10-01', numbered([med('Zinc', [['2026-10-01', '08:00']])]))).toEqual([{ number: 1, role: 'both', taken: false }])
  })

  it('colors repeat from the 7th medication on', () => {
    expect(medBg(1)).toBe('bg-med-1')
    expect(medBg(6)).toBe('bg-med-6')
    expect(medBg(7)).toBe('bg-med-1')
    expect(medBg(8)).toBe('bg-med-2')
  })

  it('the span covers every medication; none when no medication has a range', () => {
    expect(treatmentSpan(meds)).toEqual({ start: '2026-09-30', end: '2026-10-06' })
    expect(treatmentSpan(numbered([med('A', [])]))).toBeNull()
  })
})

describe('months and grid', () => {
  it('lists every month of the span, across a year change', () => {
    expect(monthsOf({ start: '2026-09-30', end: '2026-09-30' })).toEqual([{ year: 2026, month: 8 }])
    expect(monthsOf({ start: '2026-09-30', end: '2026-10-06' })).toEqual([
      { year: 2026, month: 8 },
      { year: 2026, month: 9 },
    ])
    expect(monthsOf({ start: '2026-11-20', end: '2027-02-03' }).map((m) => `${m.year}-${m.month + 1}`)).toEqual([
      '2026-11',
      '2026-12',
      '2027-1',
      '2027-2',
    ])
  })

  it('draws the weeks Monday first and completes the first and last week with the neighbouring months', () => {
    // September 2026 starts on a Tuesday and ends on a Wednesday.
    const grid = monthGrid({ year: 2026, month: 8 })
    expect(grid).toHaveLength(5)
    expect(grid.every((week) => week.length === 7)).toBe(true)
    expect(grid[0][0]).toEqual({ key: '2026-08-31', day: 31, inMonth: false })
    expect(grid[0][1]).toEqual({ key: '2026-09-01', day: 1, inMonth: true })
    expect(grid[4][2]).toEqual({ key: '2026-09-30', day: 30, inMonth: true })
    expect(grid[4][3]).toEqual({ key: '2026-10-01', day: 1, inMonth: false })
  })

  it('a month that starts on a Monday has no leading days; one that ends on a Sunday has no trailing days', () => {
    // June 2026 starts on a Monday; August 2026 ends on a Monday, March 2026 starts on Sunday.
    expect(monthGrid({ year: 2026, month: 5 })[0][0]).toEqual({ key: '2026-06-01', day: 1, inMonth: true })
    const march = monthGrid({ year: 2026, month: 2 })
    expect(march[0].filter((d) => !d.inMonth)).toHaveLength(6)
    expect(march[0][6]).toEqual({ key: '2026-03-01', day: 1, inMonth: true })
  })

  it('knows a leap February and a six-week month', () => {
    const feb = monthGrid({ year: 2028, month: 1 })
    expect(feb.flat().filter((d) => d.inMonth)).toHaveLength(29)
    // August 2026 starts on a Saturday: 6 weeks.
    expect(monthGrid({ year: 2026, month: 7 })).toHaveLength(6)
  })

  it('names the month of a day', () => {
    expect(monthOfDay('2026-10-06')).toEqual({ year: 2026, month: 9 })
  })
})

describe('parseDoses (specs/020)', () => {
  it('accepts whole numbers from 1 to 60 and nothing else', () => {
    expect(MAX_EXTENSION_DOSES).toBe(60)
    expect(parseDoses('1')).toBe(1)
    expect(parseDoses('60')).toBe(60)
    expect(parseDoses(' 7 ')).toBe(7)
    for (const bad of ['', '0', '61', '100', '1000', '-3', '2.5', '3e1', 'tres', ' ']) {
      expect(parseDoses(bad), bad).toBeNull()
    }
  })
})

describe('initialDay', () => {
  const meds = numbered([med('A', [['2026-09-30', '08:00'], ['2026-10-06', '08:00']])])

  it('is today when it falls inside the treatment, otherwise its first day', () => {
    expect(initialDay(meds, '2026-10-02')).toBe('2026-10-02')
    expect(initialDay(meds, '2026-09-30')).toBe('2026-09-30')
    expect(initialDay(meds, '2026-10-06')).toBe('2026-10-06')
    expect(initialDay(meds, '2026-09-01')).toBe('2026-09-30')
    expect(initialDay(meds, '2026-12-01')).toBe('2026-09-30')
  })

  it('is null when there is nothing to show', () => {
    expect(initialDay(numbered([med('A', [])]), '2026-10-02')).toBeNull()
  })
})

describe('firstDoseDay (specs/023)', () => {
  it('is the earliest day with any dose, canceled ones included, or null', () => {
    const a = med('A', [['2026-10-02', '08:00'], ['2026-10-01', '20:00']])
    a.doses = a.doses.map((d) => ({ ...d, status: 'canceled' as const }))

    expect(firstDoseDay([a, med('B', [['2026-10-05', '08:00']])])).toBe('2026-10-01')
    expect(firstDoseDay([med('B', [])])).toBeNull()
  })
})

describe('dosesOfDay (specs/023)', () => {
  it('is the doses of that medication on the day, whatever their status, in the order they come', () => {
    const a = med('Amoxicilina', [['2026-09-30', '08:00'], ['2026-09-30', '16:00'], ['2026-10-01', '08:00']])
    a.doses[1] = { ...a.doses[1], status: 'canceled' }

    expect(dosesOfDay(a, '2026-09-30').map((d) => new Date(d.scheduledAt).getHours())).toEqual([8, 16])
    expect(dosesOfDay(a, '2026-10-01')).toHaveLength(1)
  })

  it('is empty on a day the medication has no doses', () => {
    expect(dosesOfDay(med('A', [['2026-09-30', '08:00']]), '2026-12-25')).toEqual([])
  })
})

describe('the week of the phone calendar (specs/056)', () => {
  it('starts on Monday, steps by days across months and names the days short', () => {
    expect(weekStart('2026-10-01')).toBe('2026-09-28')
    expect(weekStart('2026-09-28')).toBe('2026-09-28')
    expect(weekStart('2026-10-04')).toBe('2026-09-28')
    expect(shiftDay('2026-09-28', 6)).toBe('2026-10-04')
    expect(shiftDay('2026-10-01', -7)).toBe('2026-09-24')
    expect(weekDays('2026-09-28').map((d) => d.day)).toEqual([28, 29, 30, 1, 2, 3, 4])
    expect(weekDays('2026-09-28').every((d) => d.inMonth)).toBe(true)
    expect(shortDay('2026-10-04')).toBe('4 oct')
  })
})

describe('numbered, with a medication «en caso de» (specs/095)', () => {
  it('leaves it out: the ones with a schedule keep 1, 2 without a gap', () => {
    const asNeeded: Medication = { ...med('Motrin', []), kind: 'as_needed', indication: 'en caso de fiebre', frequencyHours: null, durationDays: null }
    const list = numbered([med('A', [['2026-09-30', '08:00']]), asNeeded, med('B', [['2026-09-30', '09:00']])])

    expect(list.map((m) => [m.medication.name, m.number])).toEqual([['A', 1], ['B', 2]])
  })
})

// Spec 104: start and end labels.
describe('the end of an ended treatment (spec 104, R2)', () => {
  it('an end after the dose of its day stays on that day', () => {
    const m = med('A', [['2026-10-19', '08:00'], ['2026-10-20', '08:00'], ['2026-10-21', '08:00']], at('2026-10-20', '09:00'))
    expect(medicationRange(m)).toEqual({ start: '2026-10-19', end: '2026-10-20' })
  })

  it('an end before every dose it ever had has no range', () => {
    expect(medicationRange(med('A', [['2026-10-21', '08:00']], at('2026-10-19', '09:00')))).toBeNull()
    expect(numbered([med('A', [['2026-10-21', '08:00']], at('2026-10-19', '09:00'))])[0].range).toBeNull()
  })

  it('an end in a day without doses to take is a day of the treatment, with no dot', () => {
    const meds = numbered([med('L', [['2026-10-19', '08:00'], ['2026-10-20', '16:00']], at('2026-10-20', '09:00'))])
    expect(marksOn('2026-10-20', meds)).toEqual([{ number: 1, role: 'end', taken: false, noDoses: true }])
    expect(marksOn('2026-10-21', meds)).toEqual([])
    expect(slotsOn('2026-10-20', meds)).toEqual([null])
    expect(marksOn('2026-10-19', meds)).toEqual([{ number: 1, role: 'start', taken: false }])
  })

  it('a dose given after the end keeps the end on or after it', () => {
    const m = med('A', [['2026-10-19', '08:00'], ['2026-10-22', '08:00']], at('2026-10-20', '09:00'))
    m.doses[1] = { ...m.doses[1], taken: true, status: 'taken' }
    expect(medicationRange(m)).toEqual({ start: '2026-10-19', end: '2026-10-22' })
  })
})

describe('labels of a day (spec 104, R1)', () => {
  const meds = numbered([
    med('A', [['2026-10-19', '08:00'], ['2026-10-23', '08:00']]),
    med('B', [['2026-10-19', '08:00'], ['2026-10-21', '08:00']]),
    med('C', [['2026-10-19', '08:00']]),
    med('D', [['2026-10-17', '08:00'], ['2026-10-21', '08:00']]),
  ])

  it('groups by kind in the order start, end, one, numbers in medication order', () => {
    expect(labelsOn('2026-10-19', meds)).toEqual([
      { kind: 'start', numbers: [1, 2] },
      { kind: 'one', numbers: [3] },
    ])
    expect(labelsOn('2026-10-21', meds)).toEqual([{ kind: 'end', numbers: [2, 4] }])
  })

  it('has none on a day in the middle or outside', () => {
    expect(labelsOn('2026-10-20', meds)).toEqual([])
    expect(labelsOn('2026-11-01', meds)).toEqual([])
  })

  it('can have the three kinds the same day', () => {
    const three = numbered([
      med('A', [['2026-10-19', '08:00'], ['2026-10-25', '08:00']]),
      med('B', [['2026-10-15', '08:00'], ['2026-10-19', '08:00']]),
      med('C', [['2026-10-19', '08:00']]),
    ])
    expect(labelsOn('2026-10-19', three).map((l) => l.kind)).toEqual(['start', 'end', 'one'])
  })

  it('counts the most labels of a row', () => {
    const days = ['2026-10-19', '2026-10-20', '2026-10-21']
    expect(rowLabelCount(days, meds)).toBe(2)
    expect(rowLabelCount(['2026-10-20'], meds)).toBe(0)
    expect(rowLabelCount([], meds)).toBe(0)
  })

  it('has the height of the design by labels', () => {
    expect([0, 1, 2, 3].map((k) => pillHeight(k, false))).toEqual([56, 73, 91, 109])
    expect([0, 1, 2, 3].map((k) => pillHeight(k, true))).toEqual([60, 76, 97, 118])
  })

  it('says the text by design', () => {
    expect(labelText('start', [1, 2, 3], false)).toBe('Inicio')
    expect(labelText('end', [2], false)).toBe('Fin')
    expect(labelText('one', [3], false)).toBe('Un día')
    expect(labelText('start', [1, 2, 3], true)).toBe('Inicio 1·2·3')
    expect(labelText('end', [2], true)).toBe('Fin 2')
    expect(labelText('one', [3], true)).toBe('Un día 3')
  })

  it('paints one color or equal strips in order, repeating the colors from the seventh', () => {
    expect(labelBackground([1])).toBe('var(--color-med-1)')
    expect(labelBackground([7])).toBe('var(--color-med-1)')
    expect(labelBackground([1, 2])).toBe('linear-gradient(90deg, var(--color-med-1) 0.00% 50.00%, var(--color-med-2) 50.00% 100.00%)')
    expect(labelBackground([1, 2, 3])).toBe(
      'linear-gradient(90deg, var(--color-med-1) 0.00% 33.33%, var(--color-med-2) 33.33% 66.67%, var(--color-med-3) 66.67% 100.00%)',
    )
    expect(labelBackground([6, 7])).toBe('linear-gradient(90deg, var(--color-med-6) 0.00% 50.00%, var(--color-med-1) 50.00% 100.00%)')
  })
})

const names = () =>
  numbered([
    med('Amoxicilina', [['2026-10-19', '08:00'], ['2026-10-23', '08:00']]),
    med('Paracetamol', [['2026-10-19', '08:00'], ['2026-10-22', '08:00']]),
    med('Ambroxol', [['2026-10-19', '08:00'], ['2026-10-24', '08:00']]),
    med('Loratadina', [['2026-10-18', '08:00'], ['2026-10-20', '16:00']], at('2026-10-20', '09:00')),
    med('Zinc', [['2026-10-22', '08:00']]),
  ])

describe('the name of a day (spec 104, R3)', () => {
  const meds = names()
  const none = { isToday: false, selected: false }

  it('says date, chosen, starts and the state of the doses, with commas and «y»', () => {
    expect(dayName('2026-10-19', meds, { isToday: false, selected: true })).toBe(
      '19 de octubre, elegido, inicio de Amoxicilina, Paracetamol y Ambroxol · 1 Amoxicilina (sin dar), 2 Paracetamol (sin dar), 3 Ambroxol (sin dar)',
    )
  })

  it('says today only when the day has marks, and the ended end without its dot', () => {
    expect(dayName('2026-10-20', meds, { isToday: true, selected: false })).toBe('20 de octubre, hoy, fin de Loratadina (finalizado)')
    expect(dayName('2026-11-20', meds, { isToday: true, selected: false })).toBe('20 de noviembre')
  })

  it('says one-day treatments, the end of a plain one and a day with only its date', () => {
    expect(dayName('2026-10-22', meds, none)).toBe('22 de octubre, fin de Paracetamol, inicio y fin de Zinc · 2 Paracetamol (sin dar), 5 Zinc (sin dar)')
    expect(dayName('2026-10-21', meds, none)).toBe('21 de octubre')
  })

  it('a given dose says «dada»', () => {
    const base = med('A', [['2026-10-19', '08:00'], ['2026-10-20', '08:00']])
    base.doses[0] = { ...base.doses[0], taken: true, status: 'taken' }
    expect(dayName('2026-10-19', numbered([base]), none)).toBe('19 de octubre, inicio de A · 1 A (dada)')
  })
})

describe('the title and the rows of the chosen day (spec 104, R4)', () => {
  it('writes the weekday capitalized and the short day, «Hoy ·» first when it is today', () => {
    expect(weekdayShortDay('2026-10-19', false)).toBe('Lunes 19 oct')
    expect(weekdayShortDay('2026-10-24', false)).toBe('Sábado 24 oct')
    expect(weekdayShortDay('2026-10-19', true)).toBe('Hoy · lunes 19 oct')
  })

  it('lists the rows in order with numbers, names, commas and «y»', () => {
    const meds = names()
    expect(selectedDayRows('2026-10-19', meds)).toEqual([{ kind: 'start', text: '1 Amoxicilina, 2 Paracetamol y 3 Ambroxol' }])
    expect(selectedDayRows('2026-10-22', meds)).toEqual([
      { kind: 'end', text: '2 Paracetamol' },
      { kind: 'one', text: '5 Zinc' },
    ])
  })

  it('says «(finalizado)» after the name of the ended one in the end row only', () => {
    expect(selectedDayRows('2026-10-20', names())).toEqual([{ kind: 'end', text: '4 Loratadina (finalizado)' }])
  })

  it('has no rows on a day without starts or ends', () => {
    expect(selectedDayRows('2026-10-21', names())).toEqual([])
  })
})

describe('boundaries the mutator checks (spec 104)', () => {
  it('joins two names with «y» and one name alone', () => {
    const meds = numbered([med('Amoxicilina', [['2026-10-19', '08:00']]), med('Zinc', [['2026-10-19', '08:00']])])
    expect(dayName('2026-10-19', meds, { isToday: false, selected: false })).toBe(
      '19 de octubre, inicio y fin de Amoxicilina y Zinc · 1 Amoxicilina (sin dar), 2 Zinc (sin dar)',
    )
    expect(selectedDayRows('2026-10-19', meds)).toEqual([{ kind: 'one', text: '1 Amoxicilina y 2 Zinc' }])
  })

  it('an end on the very day of its last dose, or of its last dose of any status, keeps that day', () => {
    const sameDay = med('A', [['2026-10-19', '08:00'], ['2026-10-20', '08:00']], at('2026-10-20', '09:00'))
    expect(medicationRange(sameDay)).toEqual({ start: '2026-10-19', end: '2026-10-20' })
    const canceledLast = med('B', [['2026-10-19', '08:00'], ['2026-10-21', '08:00']], at('2026-10-21', '07:00'))
    expect(medicationRange(canceledLast)).toEqual({ start: '2026-10-19', end: '2026-10-21' })
  })

  it('the calendar opens on today when it is the last day of the treatment', () => {
    const meds = numbered([med('A', [['2026-10-19', '08:00'], ['2026-10-21', '08:00']])])
    expect(initialDay(meds, '2026-10-21')).toBe('2026-10-21')
    expect(initialDay(meds, '2026-10-19')).toBe('2026-10-19')
  })

  it('a month that starts on a Sunday and has 31 days needs six weeks', () => {
    expect(monthGrid({ year: 2026, month: 2 })).toHaveLength(6)
  })
})

describe('comments of the review of PR 131 (spec 104)', () => {
  it('the web writes the numbers of a label only up to three; with more it is the word alone', () => {
    expect(labelText('start', [1, 2, 3], true)).toBe('Inicio 1·2·3')
    expect(labelText('start', [1, 2, 3, 4], true)).toBe('Inicio')
    expect(labelText('end', [1, 2, 3, 4, 5, 6, 7], true)).toBe('Fin')
    expect(labelText('start', [1, 2, 3, 4], false)).toBe('Inicio')
  })

  it('a pill grows 12 px for each row of dots past the two of the design (three dots per row)', () => {
    expect(pillHeight(0, false, 6)).toBe(56)
    expect(pillHeight(0, true, 6)).toBe(60)
    expect(pillHeight(0, false, 7)).toBe(68)
    expect(pillHeight(0, true, 10)).toBe(84)
    expect(pillHeight(2, false, 6)).toBe(91)
    expect(pillHeight(2, false, 7)).toBe(103)
    expect(pillHeight(3, true, 10)).toBe(142)
    expect(pillHeight(1, false)).toBe(73)
  })

  it('«(finalizado)» is also said for a treatment that starts and is ended the same day', () => {
    const ended = med('Ibuprofeno', [['2026-10-21', '08:00']], at('2026-10-21', '12:00'))
    const meds = numbered([ended])
    expect(dayName('2026-10-21', meds, { isToday: false, selected: false })).toBe(
      '21 de octubre, inicio y fin de Ibuprofeno (finalizado) · 1 Ibuprofeno (sin dar)',
    )
    expect(selectedDayRows('2026-10-21', meds)).toEqual([{ kind: 'one', text: '1 Ibuprofeno (finalizado)' }])
    const plain = numbered([med('Zinc', [['2026-10-21', '08:00']])])
    expect(selectedDayRows('2026-10-21', plain)).toEqual([{ kind: 'one', text: '1 Zinc' }])
  })
})
