import { formatTime } from '../../shared/date'
import type { DoseStatus, TakenBy } from './types'

// What each dose looks like to the parent (specs/013). The status comes from the server, computed with its own clock,
// so every device shows the same and the phone's clock never decides it.

/** Screens that show doses ask for them again every minute while visible, so a dose turns "sin registrar" on its own. */
export const DOSE_REFETCH_MS = 60_000

/** specs/016: a dose the parent's early end of the treatment made unnecessary. Neutral: it says what happened. */
export const CANCELED_LABEL = 'Cancelada'

/** Only ever this — never "no tomada" or "olvidada": nobody marked it, that's all the app knows (Principio I). */
export const UNREGISTERED_LABEL = 'Sin registrar'

/**
 * The time chip of each state. "Sin registrar" is told apart without colour: a dashed border and its own words
 * (never red — not a medical alert — and never amber, which means "por marcar").
 */
export const DOSE_CHIP_STYLE: Record<DoseStatus, string> = {
  taken: 'bg-confirmed text-white',
  due: 'border-[1.5px] border-pending bg-pending-soft text-pending-strong',
  pending: 'bg-disabled text-muted',
  unregistered: 'border-[1.5px] border-dashed border-field-border bg-surface text-calendar-text',
  // specs/016: the treatment was ended before this dose's time; it is kept, not marked, not markable.
  canceled: 'border-[1.5px] border-dashed border-field-border bg-surface text-placeholder',
}

interface DoseLike {
  status?: DoseStatus
  taken: boolean
  scheduledAt: string
}

/**
 * The status the server sent. Only if it is missing (a backend from before specs/013 answering a newer frontend,
 * while both versions coexist) it falls back to what the phone can tell: taken, or pending/due by the time.
 */
export function statusOf(dose: DoseLike): DoseStatus {
  if (dose.status) return dose.status
  if (dose.taken) return 'taken'
  return new Date(dose.scheduledAt).getTime() > Date.now() ? 'pending' : 'due'
}

/** "Sin marcar": not marked and still in time (pending or due). What "Marcar tomas" marks. */
export function isUnmarked(dose: DoseLike): boolean {
  const status = statusOf(dose)
  return status === 'pending' || status === 'due'
}

export function isUnregistered(dose: DoseLike): boolean {
  return statusOf(dose) === 'unregistered'
}

/** "1 sin registrar" / "3 sin registrar". */
export function unregisteredText(count: number): string {
  return `${count} sin registrar`
}

/**
 * Whether the session may take this dose's mark back (specs/032): a person who can do everything may, anybody else only the
 * mark they made themselves — and a mark from before the family could share (no author) is only taken back by who can do
 * everything. An unmarked dose is always free to mark. The server enforces it; this only keeps a button that would answer 403
 * from being offered.
 */
export function canUnmarkDose(dose: { taken: boolean; takenBy?: { mine?: boolean } | null }, canManage: boolean): boolean {
  return !dose.taken || canManage || dose.takenBy?.mine === true
}

/** "a las 07:20": when a dose of a person's OWN routine was marked — it can only be theirs, so no name (specs/033, part 3). */
export function ownTakenText(takenBy: TakenBy | null | undefined): string {
  return takenBy ? `a las ${formatTime(takenBy.at)}` : ''
}

/** "por Ana, 08:05": who marked a dose and at what time (local), or '' if nobody is known (specs/032). It only records. */
export function takenByText(takenBy: TakenBy | null | undefined): string {
  if (!takenBy) return ''
  // specs/066: an own mark the server hasn't answered yet has the hour of the tap and no name.
  return takenBy.name ? `por ${takenBy.name}, ${formatTime(takenBy.at)}` : `a las ${formatTime(takenBy.at)}`
}
