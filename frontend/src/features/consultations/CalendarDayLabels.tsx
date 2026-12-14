import { labelBackground, labelText, type DayLabel } from './treatmentDays'

interface CalendarDayLabelsProps {
  labels: DayLabel[]
  desktop: boolean
  /** The chosen day is dark: a light ring keeps the label's color visible against it (spec 104, R7). */
  selected: boolean
}

/**
 * Spec 104: the «Inicio» / «Fin» / «Un día» labels at the foot of a day's pill, one per kind, in the color of the medication
 * (equal strips when several share the kind). They are only drawn: the name of the day already says what they say.
 */
export function CalendarDayLabels({ labels, desktop, selected }: CalendarDayLabelsProps) {
  const size = desktop ? 'h-[18px] rounded-[9px] text-[12px] leading-[18px]' : 'h-[15px] rounded-[8px] text-[11px] leading-[15px]'
  const ring = selected ? 'shadow-[0_0_0_1.5px_var(--color-hint-border)]' : ''
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-[3px] bottom-[3px] flex flex-col gap-[3px]">
      {labels.map(({ kind, numbers }) => (
        <span
          key={kind}
          className={`block overflow-hidden text-center font-extrabold whitespace-nowrap text-on-med ${size} ${ring}`}
          style={{ background: labelBackground(numbers) }}
        >
          {labelText(kind, numbers, desktop)}
        </span>
      ))}
    </span>
  )
}
