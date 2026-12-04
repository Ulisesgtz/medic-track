import { formatDateShortNoPad, formatTime } from '../../shared/date'
import { AS_NEEDED } from './asNeededText'
import type { AsNeededInfo, GivenDose } from './types'

// specs/095: pure functions over what was registered. Nothing here works out when a medication could be given again
// (Principio I): they only say when it was, who registered it and group the list by day.

const pad = (n: number) => String(n).padStart(2, '0')

/** The local calendar day of an instant as `YYYY-MM-DD`. */
export function localDay(instant: Date): string {
  return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`
}

/** «Hoy», «Ayer» or «1 dic» for the local day of `at`, read against `now`. */
export function dayLabel(at: string | Date, now: Date): string {
  const day = localDay(new Date(at))
  if (day === localDay(now)) return 'Hoy'
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (day === localDay(yesterday)) return 'Ayer'
  return formatDateShortNoPad(day).replace(/ \d{4}$/, '')
}

/** «hoy 03:10 · por Luis», «ayer 22:40» or «1 dic 18:05 · por Ana» (no name when the account is gone). */
export function givenWhen(dose: GivenDose, now: Date): string {
  const label = dayLabel(dose.givenAt, now)
  const day = label === 'Hoy' ? 'hoy' : label === 'Ayer' ? 'ayer' : label
  const who = dose.recordedByName ? ` · por ${dose.recordedByName}` : ''
  return `${day} ${formatTime(dose.givenAt)}${who}`
}

/** «Última: hoy 03:10 · por Luis», or «Aún no hay tomas registradas.». */
export function lastLine(info: Pick<AsNeededInfo, 'last'> | null | undefined, now: Date): string {
  return info?.last ? `Última: ${givenWhen(info.last, now)}` : AS_NEEDED.noneYet
}

export interface DayGroup {
  label: string
  doses: GivenDose[]
}

/** The registered doses (most recent first) in groups by local day: «Hoy», «Ayer», «1 dic». */
export function groupByDay(doses: GivenDose[], now: Date): DayGroup[] {
  const groups: DayGroup[] = []
  for (const dose of doses) {
    const label = dayLabel(dose.givenAt, now)
    const last = groups[groups.length - 1]
    if (last && last.label === label && localDay(new Date(last.doses[0].givenAt)) === localDay(new Date(dose.givenAt))) last.doses.push(dose)
    else groups.push({ label, doses: [dose] })
  }
  return groups
}

/** How recent a registration by somebody else must be to ask before registering another one (minutes). */
export const RECENT_MINUTES = 10

/**
 * The last registered dose, when somebody else (not `mine`) registered it fewer than 10 minutes ago: the form asks
 * «¿Registrar otra?» before saving, against two people capturing the same dose. It never blocks (two real doses are valid).
 */
export function recentByOther(info: Pick<AsNeededInfo, 'last'> | null | undefined, now: Date): GivenDose | null {
  const last = info?.last
  if (!last) return null
  const ago = now.getTime() - new Date(last.givenAt).getTime()
  if (ago < 0 || ago >= RECENT_MINUTES * 60_000) return null
  return last.recordedByName && !last.mine ? last : null
}

/** The date and the hour a new registration starts with: now, in the device's own zone. */
export function defaultGivenAt(now: Date): { date: string; time: string } {
  return { date: localDay(now), time: formatTime(now) }
}

/** The instant of a local `YYYY-MM-DD` and `HH:MM`, or null if either is missing or impossible. */
export function givenAtOf(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const t = /^(\d{2}):(\d{2})$/.exec(time)
  if (!d || !t) return null
  const instant = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]))
  // JS moves an hour that does not exist (the clocks jump forward) to another one: that is not the hour that was asked for.
  const sameClock = instant.getHours() === Number(t[1]) && instant.getMinutes() === Number(t[2])
  return Number.isNaN(instant.getTime()) || localDay(instant) !== date || !sameClock ? null : instant
}
