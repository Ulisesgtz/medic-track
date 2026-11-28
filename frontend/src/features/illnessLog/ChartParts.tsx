import { useRef, useState, type ReactNode } from 'react'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { selectedFill } from '../../shared/ui/selection'
import { PERIOD_KINDS, PERIOD_LABELS, pointReading, rangeText, type PeriodKind, type Range } from './chartLogic'
import { cardClassOf, chartCard } from './chartStyles'
import { ILLNESS } from './illnessLogText'
import type { ChartPoint } from './types'

const arrowClass =
  'flex size-11 flex-none cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-hint-border bg-surface text-[22px] font-extrabold text-action disabled:cursor-not-allowed disabled:opacity-40'

/** The chart is the paid plan's: the card says so and opens the app's one plan notice. The chart is never asked here. */
export function LockedCard({ desktop, onViewPlans }: { desktop: boolean; onViewPlans: () => void }) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <section aria-label={ILLNESS.chartTitle} className={`${chartCard} flex ${desktop ? 'items-center gap-6 p-6' : 'flex-col gap-2.5 p-[18px]'}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className={`flex items-center gap-2.5 ${desktop ? '' : 'justify-between'}`}>
          <h2 className={`font-extrabold text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{ILLNESS.chartTitle}</h2>
          <span className="flex-none rounded-full border border-hint-border bg-hint px-2.5 py-1 text-[12px] font-extrabold text-action">{ILLNESS.planBadge}</span>
        </div>
        <p className={`leading-normal text-body ${desktop ? 'text-[16px]' : 'text-[15px]'}`}>{ILLNESS.chartLocked}</p>
      </div>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex flex-none cursor-pointer items-center rounded-[14px] border-2 border-action bg-transparent text-[15px] font-extrabold text-action hover:bg-hint ${desktop ? 'min-h-12 px-[22px]' : 'min-h-11 self-start px-[18px]'}`}
      >
        {ILLNESS.showChart}
      </button>
      {open && <FreemiumLimitModal reason="illness_chart" opener={opener} onStayFree={() => setOpen(false)} onViewPlans={onViewPlans} />}
    </section>
  )
}

export function ChartFailed({ desktop, onRetry }: { desktop: boolean; onRetry: () => void }) {
  return (
    <section aria-label={ILLNESS.chartTitle} className={`${cardClassOf(desktop)} items-start`}>
      <p className="text-[15px] text-body">{ILLNESS.chartFailed}</p>
      <button type="button" onClick={onRetry} className="min-h-11 cursor-pointer text-[15px] font-extrabold text-action hover:underline">
        {ILLNESS.retry}
      </button>
    </section>
  )
}

export function ChartLoading({ desktop }: { desktop: boolean }) {
  return (
    <section aria-label={ILLNESS.chartLoading} aria-busy="true" className={cardClassOf(desktop)}>
      <p className="text-[15px] text-body">{ILLNESS.chartLoading}</p>
    </section>
  )
}

function Arrow({ label, glyph, disabled, onClick }: { label: string; glyph: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={arrowClass}>
      {glyph}
    </button>
  )
}

export function PeriodTabs({ kind, desktop, onChange }: { kind: PeriodKind; desktop: boolean; onChange: (k: PeriodKind) => void }) {
  return (
    <div role="group" aria-label={ILLNESS.chartPeriods} className="flex flex-wrap gap-2">
      {PERIOD_KINDS.map((k) => {
        const on = kind === k
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(k)}
            className={`min-h-11 cursor-pointer rounded-full border-[1.5px] text-[15px] ${desktop ? 'px-[18px]' : 'px-4'} ${on ? `${selectedFill} font-extrabold` : 'border-hint-border bg-surface font-bold text-action'}`}
          >
            {PERIOD_LABELS[k]}
          </button>
        )
      })}
    </div>
  )
}

interface PeriodNavProps {
  kind: PeriodKind
  range: Range | null
  canGoEarlier: boolean
  canGoLater: boolean
  onEarlier: () => void
  onLater: () => void
}

/** ‹ the period › — «Todo» has no neighbours. */
export function PeriodNav({ kind, range, canGoEarlier, canGoLater, onEarlier, onLater }: PeriodNavProps) {
  const arrows = kind !== 'all'
  return (
    <div className="flex items-center gap-2">
      {arrows && <Arrow label={ILLNESS.chartPrevious} glyph="‹" disabled={!canGoEarlier} onClick={onEarlier} />}
      {range && <span className="min-w-[96px] text-center text-[15px] font-extrabold text-ink tabular-nums">{rangeText(range.from, range.to)}</span>}
      {arrows && <Arrow label={ILLNESS.chartNext} glyph="›" disabled={!canGoLater} onClick={onLater} />}
    </div>
  )
}

/** The fixed reading of the chosen temperature with ‹ › between the points; a sentence when the period has none. */
export function Reading({ points, selected, desktop, onChoose }: { points: ChartPoint[]; selected: number | null; desktop: boolean; onChoose: (i: number) => void }) {
  if (selected === null) {
    return <p className={`rounded-[14px] border border-hint-border bg-hint px-4 py-3.5 font-semibold text-ink ${desktop ? 'text-[16px]' : 'text-[15px]'}`}>{ILLNESS.chartEmpty}</p>
  }
  return (
    <div aria-live="polite" className="flex items-center gap-2">
      <Arrow label={ILLNESS.readingPrevious} glyph="‹" disabled={selected === 0} onClick={() => onChoose(selected - 1)} />
      <span className={`min-w-0 flex-1 text-center font-extrabold text-ink tabular-nums ${desktop ? 'text-[18px]' : 'text-[16px]'}`}>{pointReading(points[selected])}</span>
      <Arrow label={ILLNESS.readingNext} glyph="›" disabled={selected === points.length - 1} onClick={() => onChoose(selected + 1)} />
    </div>
  )
}

/** The tabs and the period's arrows: side by side on the web, one under the other on the phone. */
export function PeriodControls({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  return desktop ? <div className="flex flex-wrap items-center justify-between gap-4">{children}</div> : <>{children}</>
}
