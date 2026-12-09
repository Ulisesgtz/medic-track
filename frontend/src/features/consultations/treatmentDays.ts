// specs/019: what the treatment calendar shows, derived from the doses the consultation detail already brings and read
// in the parent's local time (the same clock as the dose chips). Nothing is stored and nothing changes a dose, a range
// or a status: it only presents them (FR-008). Days are `YYYY-MM-DD` strings, which sort as dates.

import { LONG_MONTHS, WEEKDAYS } from '../../shared/date'
import type { Dose, Medication } from './types'

/** Local day of an instant as `YYYY-MM-DD`. */
export const dayKey = (instant: string | Date) => {
  const d = new Date(instant)
  return dayKeyOf(d.getFullYear(), d.getMonth(), d.getDate())
}

/** `month` is 0-based; out-of-range days and months roll over like `Date` does. */
export function dayKeyOf(year: number, month: number, day: number) {
  const d = new Date(year, month, day)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface Range {
  start: string
  end: string
}

/**
 * The days a medication has doses to take, sorted: those of every dose that was not canceled (specs/016 — a treatment
 * ended early cancels the doses that hadn't come; specs/020 — doses added to the end count like any other).
 */
export function medicationDays(medication: Medication): string[] {
  return [...new Set(medication.doses.filter((d) => d.status !== 'canceled').map((d) => dayKey(d.scheduledAt)))].sort()
}

/**
 * The start and the end of a medication (specs/020, 104). It starts on its first day with a dose to take. Without `endedAt`
 * it ends on the last one. An ended treatment (spec 104, R2) ends on the day it was ended, kept between the last dose that
 * was not canceled (a dose given after the end still counts) and the last dose of any status (it is never stretched). One
 * ended before its first dose has none.
 */
export function medicationRange(medication: Medication): Range | null {
  const days = medicationDays(medication)
  if (days.length === 0) return null
  const start = days[0]
  const last = days[days.length - 1]
  if (!medication.endedAt) return { start, end: last }
  const lastAny = medication.doses.map((d) => dayKey(d.scheduledAt)).sort().pop() as string
  const ended = dayKey(medication.endedAt)
  return { start, end: ended < last ? last : ended > lastAny ? lastAny : ended }
}

export const MED_COLOR_COUNT = 6

/** Tailwind needs whole class names in the source: one per `--color-med-N` token (src/index.css). */
export const MED_BG = ['bg-med-1', 'bg-med-2', 'bg-med-3', 'bg-med-4', 'bg-med-5', 'bg-med-6'] as const

export const MED_BORDER = ['border-med-1', 'border-med-2', 'border-med-3', 'border-med-4', 'border-med-5', 'border-med-6'] as const

/** The background class of the N-th medication of the consultation (1-based); from the 7th on the colors repeat. */
export const medBg = (number: number) => MED_BG[(number - 1) % MED_COLOR_COUNT]

/** Its border color (the ring of a dot in a day cell, specs/022). */
export const medBorder = (number: number) => MED_BORDER[(number - 1) % MED_COLOR_COUNT]

export interface NumberedMedication {
  /** 1-based, by its place in the consultation: the second indicator next to the color. */
  number: number
  medication: Medication
  /** First and last day with doses to take; null when it has none. */
  range: Range | null
  /** Every day with doses to take. */
  days: Set<string>
  /** The doses to take each day (the canceled ones are left out): what says whether its dot is filled. */
  dayDoses: Map<string, Dose[]>
}

/**
 * The medications with a schedule, numbered by their place among themselves (the number and the color of the calendar).
 * An «en caso de» medication (specs/095) has no doses and no place in the calendar: it takes no number, so the others keep
 * theirs 1, 2, 3 without a gap.
 */
export const numbered = (medications: Medication[]): NumberedMedication[] =>
  medications
    .filter((medication) => medication.kind !== 'as_needed')
    .map((medication, i) => {
    const days = medicationDays(medication)
    const dayDoses = new Map<string, Dose[]>()
    for (const dose of medication.doses) {
      if (dose.status === 'canceled') continue
      const key = dayKey(dose.scheduledAt)
      dayDoses.set(key, [...(dayDoses.get(key) ?? []), dose])
    }
    return {
      number: i + 1,
      medication,
      range: medicationRange(medication),
      days: new Set(days),
      dayDoses,
    }
  })

/** What a medication is on a day it has doses: where its treatment starts, ends, both (one day) or neither. */
export type MarkRole = 'start' | 'end' | 'both' | 'mid'

export interface DayMark {
  number: number
  role: MarkRole
  /** Every dose of this medication that day was given: the dot is filled (specs/022). */
  taken: boolean
  /** Spec 104: the end of an ended treatment on a day with no dose to take: it is a day of the treatment but has no dot. */
  noDoses?: true
}

const roleOn = (range: Range, day: string): MarkRole =>
  day === range.start ? (day === range.end ? 'both' : 'start') : day === range.end ? 'end' : 'mid'

/** The mark of one medication on a day, or null: it has doses to take that day, or it is its end with none (spec 104). */
const markOn = (m: NumberedMedication, day: string): DayMark | null => {
  const hasDoses = m.days.has(day)
  if (!m.range || (!hasDoses && day !== m.range.end)) return null
  const doses = m.dayDoses.get(day) ?? []
  const mark: DayMark = { number: m.number, role: roleOn(m.range, day), taken: doses.length > 0 && doses.every((d) => d.taken) }
  return hasDoses ? mark : { ...mark, noDoses: true }
}

/** The marks of a day, in the order of the medications. */
export const marksOn = (day: string, meds: NumberedMedication[]): DayMark[] => meds.flatMap((m) => markOn(m, day) ?? [])

/**
 * One slot per medication of the consultation, in its order: the mark if it has doses that day, `null` if not. A dot keeps
 * its place whether or not the others have doses, so its position says which medication it is (specs/022): the colors of the
 * design are not always told apart, and never are the only way to know.
 */
export const slotsOn = (day: string, meds: NumberedMedication[]): (DayMark | null)[] => {
  const marks = marksOn(day, meds)
  return meds.map((m) => {
    const mark = marks.find((x) => x.number === m.number)
    return mark && !mark.noDoses ? mark : null
  })
}

/** «1 Amoxicilina (dada)»: a mark without its role, the state of its dot in words. */
const doseLabel = (mark: DayMark, name: string) => `${mark.number} ${name} (${mark.taken ? 'dada' : 'sin dar'})`

/** First and last day of the whole treatment (every medication), or null when none has a range. */
export function treatmentSpan(meds: NumberedMedication[]): Range | null {
  const ranges = meds.flatMap((m) => (m.range ? [m.range] : []))
  if (ranges.length === 0) return null
  return {
    start: ranges.map((r) => r.start).sort()[0],
    end: ranges.map((r) => r.end).sort().reverse()[0],
  }
}

export interface Month {
  year: number
  /** 0-based. */
  month: number
}

/** Every month from the one of the first day to the one of the last: the calendar never goes to an empty month. */
export function monthsOf(span: Range): Month[] {
  const [sy, sm] = span.start.split('-').map(Number)
  const [ey, em] = span.end.split('-').map(Number)
  const months: Month[] = []
  for (let y = sy, m = sm - 1; y < ey || (y === ey && m <= em - 1); m++) {
    if (m > 11) {
      m = 0
      y++
    }
    months.push({ year: y, month: m })
  }
  return months
}

export interface GridDay {
  key: string
  day: number
  /** False for the days of the neighbouring months that complete the first and last week. */
  inMonth: boolean
}

/** The weeks of a month, Monday first, as rows of 7 days. */
export function monthGrid({ year, month }: Month): GridDay[][] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const weeks = Math.ceil((lead + daysInMonth) / 7)
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = new Date(year, month, 1 - lead + w * 7 + d)
      return { key: dayKey(date), day: date.getDate(), inMonth: date.getMonth() === month }
    }),
  )
}

/** Today when it falls inside the treatment; otherwise its first day. Null when there is no treatment to show. */
export function initialDay(meds: NumberedMedication[], today: string): string | null {
  const span = treatmentSpan(meds)
  if (!span) return null
  return span.start <= today && today <= span.end ? today : span.start
}

/**
 * The first day with any dose at all, canceled ones included, or null. The fallback when the calendar has no day to show
 * (a treatment ended before its first dose: every dose is canceled), so the cards still show those doses (specs/023).
 */
export function firstDoseDay(medications: Medication[]): string | null {
  const days = medications.flatMap((m) => m.doses.map((d) => dayKey(d.scheduledAt))).sort()
  return days[0] ?? null
}

/** The doses of one medication on the day (any status, canceled ones included), in the order the detail brings them. */
export const dosesOfDay = (medication: Medication, day: string): Dose[] =>
  medication.doses.filter((dose) => dayKey(dose.scheduledAt) === day)

/** The most doses one extension may add (the backend's `MaxExtensionDoses`, specs/020). */
export const MAX_EXTENSION_DOSES = 60

/** A whole number from 1 to 60 typed as text, or null. */
export function parseDoses(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null
  const n = Number(text)
  return n >= 1 && n <= MAX_EXTENSION_DOSES ? n : null
}

/** "30 de septiembre" of a `YYYY-MM-DD` day. */
export const longDay = (day: string) => {
  const [, month, date] = day.split('-').map(Number)
  return `${date} de ${LONG_MONTHS[month - 1]}`
}

/** The month the day belongs to. */
export const monthOfDay = (day: string): Month => {
  const [year, month] = day.split('-').map(Number)
  return { year, month: month - 1 }
}

/** The day `n` days after (or before, with a negative `n`) the given one. */
export const shiftDay = (day: string, n: number) => {
  const [year, month, date] = day.split('-').map(Number)
  return dayKeyOf(year, month - 1, date + n)
}

/** specs/056 (research R6): the Monday that starts the week of a day — the phone's calendar shows one week at a time. */
export const weekStart = (day: string) => {
  const [year, month, date] = day.split('-').map(Number)
  return shiftDay(day, -((new Date(year, month - 1, date).getDay() + 6) % 7))
}

/** The seven days of the week that starts on `monday`, as the month grid's days (`inMonth` is always true: nothing is hidden). */
export const weekDays = (monday: string): GridDay[] =>
  Array.from({ length: 7 }, (_, i) => {
    const key = shiftDay(monday, i)
    return { key, day: Number(key.slice(8)), inMonth: true }
  })

/** «20 oct» of a `YYYY-MM-DD` day. */
export const shortDay = (day: string) => {
  const [, month, date] = day.split('-').map(Number)
  return `${date} ${LONG_MONTHS[month - 1].slice(0, 3)}`
}

export type LabelKind = 'start' | 'end' | 'one'

export interface DayLabel {
  kind: LabelKind
  /** The medications of that kind that day, in the order of the dots. */
  numbers: number[]
}

const LABEL_OF_ROLE: Record<MarkRole, LabelKind | null> = { start: 'start', end: 'end', both: 'one', mid: null }
const LABEL_KINDS: LabelKind[] = ['start', 'end', 'one']

/** Spec 104: the labels of a day, one per kind (never one per medication), in the order start, end, one. */
export const labelsOn = (day: string, meds: NumberedMedication[]): DayLabel[] => {
  const marks = marksOn(day, meds)
  return LABEL_KINDS.map((kind) => ({ kind, numbers: marks.filter((m) => LABEL_OF_ROLE[m.role] === kind).map((m) => m.number) })).filter(
    (label) => label.numbers.length > 0,
  )
}

/** The most labels any day of a row has: all the pills of the row take the same height. */
export const rowLabelCount = (days: string[], meds: NumberedMedication[]): number =>
  Math.max(0, ...days.map((day) => labelsOn(day, meds).length))

/** Rows of dots the design has room for (three dots per row): the mock draws up to six medications. */
const DOT_ROWS_IN_DESIGN = 2
const DOTS_PER_ROW = 3
/** A dot is 9 px and the gap 3 px. */
const DOT_ROW_PX = 12

/**
 * Height in px of a pill whose row has `k` labels (the design: 56/73/91/109 on the phone, 60/76/97/118 on the web). From
 * the seventh medication a third row of dots would fall under the labels, so each row past the two of the design adds 12 px.
 */
export const pillHeight = (k: number, desktop: boolean, dots = 0): number => {
  const base = k === 0 ? (desktop ? 60 : 56) : 55 + (desktop ? 21 : 18) * k
  return base + DOT_ROW_PX * Math.max(0, Math.ceil(dots / DOTS_PER_ROW) - DOT_ROWS_IN_DESIGN)
}

const LABEL_WORD: Record<LabelKind, string> = { start: 'Inicio', end: 'Fin', one: 'Un día' }

/**
 * The most numbers a web label writes. The mock draws up to three and that is what fits in a 1280 px cell; with more, the
 * label is the word alone (the strips keep one color per medication, and the name of the day and the card say which).
 */
const MAX_NUMBERS_IN_LABEL = 3

/** «Inicio» on the phone; the web adds the numbers, up to three: «Inicio 1·2·3». */
export const labelText = (kind: LabelKind, numbers: number[], desktop: boolean): string =>
  desktop && numbers.length <= MAX_NUMBERS_IN_LABEL ? `${LABEL_WORD[kind]} ${numbers.join('·')}` : LABEL_WORD[kind]

const medColorVar = (number: number) => `var(--color-med-${((number - 1) % MED_COLOR_COUNT) + 1})`

/** One color, or equal strips in the order of the medications (the order of the dots). */
export const labelBackground = (numbers: number[]): string => {
  if (numbers.length === 1) return medColorVar(numbers[0])
  const strips = numbers.map((n, i) => `${medColorVar(n)} ${((i * 100) / numbers.length).toFixed(2)}% ${(((i + 1) * 100) / numbers.length).toFixed(2)}%`)
  return `linear-gradient(90deg, ${strips.join(', ')})`
}

/** «A, B y C». */
const joinNames = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`)

/** The medication's name, with «(finalizado)» when it has `endedAt` and the mark is its end (or its only day). */
const nameAtEnd = (m: NumberedMedication, role: MarkRole) => m.medication.name + ((role === 'end' || role === 'both') && m.medication.endedAt ? ' (finalizado)' : '')

const medOf = (meds: NumberedMedication[], mark: DayMark) => meds.find((m) => m.number === mark.number) as NumberedMedication

const ROLE_PREFIX: Record<LabelKind, string> = { start: 'inicio de ', end: 'fin de ', one: 'inicio y fin de ' }

/**
 * Spec 104 (R3): what a screen reader says of a day: the date, «hoy» (only on a day of the treatment), «elegido», what starts
 * and ends, and then the state of each dot: «19 de octubre, elegido, inicio de A, B y C · 1 A (dada), 2 B (sin dar)».
 */
export function dayName(day: string, meds: NumberedMedication[], { isToday, selected }: { isToday: boolean; selected: boolean }): string {
  const marks = marksOn(day, meds)
  const parts = [longDay(day)]
  if (isToday && marks.length > 0) parts.push('hoy')
  if (selected) parts.push('elegido')
  for (const kind of LABEL_KINDS) {
    const group = marks.filter((m) => LABEL_OF_ROLE[m.role] === kind)
    if (group.length > 0) parts.push(ROLE_PREFIX[kind] + joinNames(group.map((m) => nameAtEnd(medOf(meds, m), m.role))))
  }
  const doses = marks.filter((m) => !m.noDoses).map((m) => doseLabel(m, medOf(meds, m).medication.name))
  return parts.join(', ') + (doses.length > 0 ? ` · ${doses.join(', ')}` : '')
}

/** «Lunes 19 oct»; «Hoy · lunes 19 oct» when it is today (spec 104, R4). */
export function weekdayShortDay(day: string, isToday: boolean): string {
  const [year, month, date] = day.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(year, month - 1, date).getDay()]
  return isToday ? `Hoy · ${weekday} ${shortDay(day)}` : `${weekday[0].toUpperCase()}${weekday.slice(1)} ${shortDay(day)}`
}

/** The rows of the chosen day's card: per kind, «1 Amoxicilina, 2 Paracetamol y 3 Ambroxol». */
export function selectedDayRows(day: string, meds: NumberedMedication[]): { kind: LabelKind; text: string }[] {
  const marks = marksOn(day, meds)
  return LABEL_KINDS.flatMap((kind) => {
    const group = marks.filter((m) => LABEL_OF_ROLE[m.role] === kind)
    return group.length === 0 ? [] : [{ kind, text: joinNames(group.map((m) => `${m.number} ${nameAtEnd(medOf(meds, m), m.role)}`)) }]
  })
}
