import { dayMonth, entryDay, entryTime } from './groupByDay'
import { ILLNESS, siteName, temperatureText } from './illnessLogText'
import type { ChartPoint } from './types'

// specs/082 US2: the temperature chart's pure part. It only places what was written: a period, an axis that fits the values and the
// marks of time. No reference line, no band, no average (Principio I).

export type PeriodKind = '3d' | '7d' | '30d' | 'all'
export const PERIOD_KINDS: PeriodKind[] = ['3d', '7d', '30d', 'all']
export const PERIOD_LABELS: Record<PeriodKind, string> = { '3d': '3 días', '7d': '7 días', '30d': '30 días', all: 'Todo' }
const DAYS: Record<Exclude<PeriodKind, 'all'>, number> = { '3d': 3, '7d': 7, '30d': 30 }

export interface Range {
  from: Date
  to: Date
}

const DAY_MS = 86_400_000
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The visible period: whole local days ending at the end of today, `offset` periods back; null for «Todo». */
export function periodRange(kind: PeriodKind, offset: number, now: Date): Range | null {
  if (kind === 'all') return null
  const n = DAYS[kind]
  const to = addDays(startOfDay(now), 1 - offset * n)
  return { from: addDays(to, -n), to }
}

/** «Todo»: from the first temperature's day to the end of the last one's. */
export function allRange(first: string, last: string): Range {
  const from = startOfDay(new Date(first))
  const to = addDays(startOfDay(new Date(last)), 1)
  return { from, to }
}

/** «1 – 3 dic», «28 nov – 3 dic» or «3 dic» (the end is exclusive: the last day shown is the one before). */
export function rangeText(from: Date, to: Date): string {
  const lastDay = addDays(to, -1)
  if (dayKey(lastDay) === dayKey(from)) return dayMonth(dayKey(from))
  if (from.getMonth() === lastDay.getMonth() && from.getFullYear() === lastDay.getFullYear()) return `${from.getDate()} – ${dayMonth(dayKey(lastDay))}`
  return `${dayMonth(dayKey(from))} – ${dayMonth(dayKey(lastDay))}`
}

/** Whether the subject has a temperature before the period (to offer the arrow back). */
export function hasEarlier(first: string | null, from: Date): boolean {
  return first !== null && new Date(first).getTime() < from.getTime()
}

/** The range drawn: the period, or for «Todo» from the first to the last temperature; null when there is none. */
export function rangeOf(period: Range | null, first: string | null, last: string | null): Range | null {
  if (period) return period
  return first && last ? allRange(first, last) : null
}

/** Which point is shown in the reading: the one chosen if it is still there, else the latest; null with no points. */
export function selectedIndex(points: { id: string }[], chosen: string | null): number | null {
  if (points.length === 0) return null
  const found = chosen === null ? -1 : points.findIndex((p) => p.id === chosen)
  return found >= 0 ? found : points.length - 1
}

/** What the server is asked: the period's instants; nothing for «Todo». */
export function toRequest(range: Range | null): { from: string; to: string } | null {
  return range ? { from: range.from.toISOString(), to: range.to.toISOString() } : null
}

export interface TempAxis {
  min: number
  max: number
  ticks: number[]
}

/** The vertical axis fits what was written, half a degree beyond each end, with whole-degree marks at one even step. */
export function tempAxis(values: number[]): TempAxis {
  const lo = values.length ? Math.min(...values) : 37
  const hi = values.length ? Math.max(...values) : 37
  const min = lo - 0.5
  const max = hi + 0.5
  const whole = (step: number) => {
    const out: number[] = []
    for (let t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) out.push(Math.round(t))
    return out
  }
  const step = [1, 2, 5].find((s) => whole(s).length <= 7) ?? 10
  return { min, max, ticks: whole(step) }
}

export interface TimeTick {
  at: number
  label: string
  /** A day's mark (its date); the others are hours. */
  day: boolean
}

/** The marks of the time axis: every day (the dates thin out as the period grows) and, for three days on the web, the 6, 12 and 18 hours (the phone's width has no room for them next to the dates). */
export function timeTicks(from: Date, to: Date, kind: PeriodKind, desktop: boolean): TimeTick[] {
  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS)
  const every = kind === '30d' ? 5 : kind === 'all' ? Math.max(1, Math.ceil(days / 5)) : 1
  const out: TimeTick[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i)
    if (i % every === 0) out.push({ at: d.getTime(), label: dayMonth(dayKey(d)), day: true })
    if (kind === '3d' && desktop) for (const h of [6, 12, 18]) out.push({ at: new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime(), label: `${h}:00`, day: false })
  }
  return out
}

/** «3 dic · 03:10 · 38.5 °C · Axilar», in the hour its writer saw. */
export function pointReading(p: ChartPoint): string {
  const parts = [dayMonth(entryDay(p)), entryTime(p), temperatureText(p.temperature)]
  if (p.measureSite) parts.push(siteName(p.measureSite))
  return parts.join(' · ')
}

/** The chart's accessible name: how many temperatures and which days. */
export const chartName = (count: number, from: Date, to: Date) => ILLNESS.chartName(count, rangeText(from, to))
