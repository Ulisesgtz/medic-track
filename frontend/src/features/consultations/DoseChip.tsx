import { useId } from 'react'
import { formatTime } from '../../shared/date'
import { CANCELED_LABEL, DOSE_CHIP_STYLE, UNREGISTERED_LABEL, canUnmarkDose, ownTakenText, statusOf, takenByText } from './doseStatus'
import { SAVING } from '../../shared/marks/markText'
import { usePendingMark } from '../../shared/marks/usePendingMarks'
import type { Dose } from './types'

interface DoseChipViewProps {
  dose: Pick<Dose, 'id' | 'scheduledAt' | 'taken' | 'status' | 'takenBy'>
  canManage: boolean
  pending: boolean
  onToggle: () => void
  /** A dose of the person's own routine: «a las 07:20» instead of «por Ana, 07:20» (specs/033, part 3). */
  own?: boolean
}

/**
 * One dose as a time chip, by the status the server sends (specs/013): "08:00 ✓" taken, amber while it's "por marcar", grey while
 * it hasn't come, and "sin registrar" (dashed border and those words). A toggle whose name starts with its visible text and ends in "toma de 08:00" (WCAG 2.5.3), marked in
 * aria-pressed. Since specs/056 only a supplement routine's doses use it (`RoutineDoseChip`); a medication's are `DoseRow`.
 */
export function DoseChipView({ dose, canManage, pending, onToggle, own = false }: DoseChipViewProps) {
  const time = formatTime(dose.scheduledAt)
  const status = statusOf(dose)
  const unregistered = status === 'unregistered'
  const canceled = status === 'canceled'
  const stateId = `${useId()}-state`
  // Specs/032: a mark somebody else made is only taken back by who can do everything.
  const locked = !canUnmarkDose(dose, canManage)
  // Who marked it (specs/032): a line under the time, and its sentence as part of the accessible description.
  // specs/066: a mark that has travelled for two seconds says so instead.
  const { slow } = usePendingMark(dose.id)
  const author = slow ? SAVING : dose.taken ? (own ? ownTakenText(dose.takenBy) : takenByText(dose.takenBy)) : ''
  const described = unregistered || canceled || author !== ''

  return (
    <button
      type="button"
      aria-pressed={dose.taken}
      aria-label={`${time}${dose.taken ? ' ✓' : ''}, toma de ${time}`}
      aria-describedby={described ? stateId : undefined}
      disabled={pending || canceled || locked}
      title={locked ? 'Solo quien la marcó o un Tutor puede quitar esta marca' : undefined}
      onClick={onToggle}
      className={`flex min-h-11 min-w-[76px] max-w-40 flex-1 cursor-pointer flex-col items-center justify-center rounded-xl text-sm font-extrabold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
        described ? 'py-1.5 leading-tight' : 'py-3'
      } ${canceled || locked ? 'disabled:opacity-100' : ''} ${DOSE_CHIP_STYLE[status]}`}
    >
      <span className={canceled ? 'line-through' : undefined}>
        {time}
        {dose.taken ? ' ✓' : ''}
      </span>
      {(unregistered || canceled) && (
        <>
          <span aria-hidden="true" className="text-xs font-bold text-slate-600">
            {canceled ? 'cancelada' : 'sin registrar'}
          </span>
          <span id={stateId} className="sr-only">
            {canceled ? CANCELED_LABEL : UNREGISTERED_LABEL}
          </span>
        </>
      )}
      {author && !unregistered && !canceled && (
        <>
          <span aria-hidden="true" className="max-w-full truncate px-1 text-xs font-bold">
            {author}
          </span>
          <span id={stateId} className="sr-only">
            {slow ? SAVING : `Marcada ${author}`}
          </span>
        </>
      )}
    </button>
  )
}
