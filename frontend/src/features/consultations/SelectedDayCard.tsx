import { useId } from 'react'
import type { LabelKind } from './treatmentDays'

const TERM: Record<LabelKind, string> = { start: 'Inicio', end: 'Fin', one: 'Un día' }

interface SelectedDayCardProps {
  /** «Lunes 19 oct» / «Hoy · lunes 19 oct». */
  title: string
  /** What starts and ends that day; none on a day with neither. */
  rows: { kind: LabelKind; text: string }[]
  desktop: boolean
}

/** Spec 104 (R4): the chosen day says what starts and what ends in it, under the calendar. It only records: no advice. */
export function SelectedDayCard({ title, rows, desktop }: SelectedDayCardProps) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className={`flex flex-col gap-1.5 rounded-[22px] bg-surface px-4 py-3.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)] ${desktop ? 'max-w-[420px]' : ''}`}
    >
      <h3 id={titleId} className="text-[16px] font-black text-ink">
        {title}
      </h3>
      {rows.map(({ kind, text }) => (
        <div key={kind} className="flex gap-2.5 text-[15px] leading-[1.4] text-body">
          <span className="w-[52px] shrink-0 font-extrabold text-ink">{TERM[kind]}</span>
          <span className="font-semibold">{text}</span>
        </div>
      ))}
    </section>
  )
}
