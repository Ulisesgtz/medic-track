import type { IllnessEntry } from './types'

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

type When = Pick<IllnessEntry, 'recordedAt' | 'utcOffsetMinutes'>

/** The entry's moment shifted to the zone of who wrote it down, so its UTC fields read as the wall clock they saw. */
function wall(entry: When): Date {
  return new Date(new Date(entry.recordedAt).getTime() + entry.utcOffsetMinutes * 60000)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The day (YYYY-MM-DD) and the hour («03:10») of a wall-clock date, as the one who wrote the entry saw them. */
const dayOf = (w: Date) => `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`
const timeOf = (w: Date) => `${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`

/** The day of the entry (YYYY-MM-DD) as its writer saw it. */
export const entryDay = (entry: When): string => dayOf(wall(entry))

/** The hour of the entry («03:10») as its writer saw it. */
export const entryTime = (entry: When): string => timeOf(wall(entry))

/** «3 dic» of a YYYY-MM-DD day. */
export function dayMonth(day: string): string {
  const [, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

function shift(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + by))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** «Hoy», «Ayer» or «Martes 1 dic». */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Hoy'
  if (day === shift(today, -1)) return 'Ayer'
  const [y, m, d] = day.split('-').map(Number)
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${dayMonth(day)}`
}

export interface DayGroup {
  day: string
  label: string
  entries: IllnessEntry[]
}

/** The list (newest first) in groups by day, keeping the order. */
export function groupByDay(entries: IllnessEntry[], today: string): DayGroup[] {
  const groups: DayGroup[] = []
  for (const entry of entries) {
    const day = entryDay(entry)
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.entries.push(entry)
    else groups.push({ day, label: dayLabel(day, today), entries: [entry] })
  }
  return groups
}
