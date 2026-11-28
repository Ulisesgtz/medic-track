import { useRef, useState } from 'react'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { selectedFill } from '../../shared/ui/selection'
import type { Subject } from '../../shared/subject'
import { IllnessLogApiError } from './api'
import {
  PERIOD_KINDS,
  PERIOD_LABELS,
  allRange,
  chartName,
  hasEarlier,
  periodRange,
  pointReading,
  rangeText,
  toRequest,
  type PeriodKind,
} from './chartLogic'
import { useIllnessChart } from './hooks'
import { ILLNESS } from './illnessLogText'
import { TemperatureChart } from './TemperatureChart'
import { useLocalDay } from '../../shared/useLocalDay'

const card = 'rounded-2xl border border-line bg-surface'
const arrowClass =
  'flex size-11 flex-none cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-hint-border bg-surface text-[22px] font-extrabold text-action disabled:cursor-not-allowed disabled:opacity-40'

/** The chart is the paid plan's: the card says so and opens the app's one plan notice. The chart is never asked here. */
function LockedCard({ desktop, onViewPlans }: { desktop: boolean; onViewPlans: () => void }) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <section aria-label={ILLNESS.chartTitle} className={`${card} flex ${desktop ? 'items-center gap-6 p-6' : 'flex-col gap-2.5 p-[18px]'}`}>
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

interface IllnessChartBlockProps {
  subject: Subject
  /** The plan of what the log belongs to is the free one: nothing is asked. */
  free: boolean
  desktop: boolean
  onViewPlans: () => void
}

/**
 * The temperature chart of the bitácora (specs/082 US2): the period tabs (3 días · 7 días · 30 días · Todo) with ‹ › to earlier
 * periods, a fixed reading of the chosen temperature with ‹ › between the points, and the drawing. It only places what was written.
 * The free plan sees the plan card instead and the app does not ask the server for the data (which would refuse it anyway).
 */
export function IllnessChartBlock({ subject, free, desktop, onViewPlans }: IllnessChartBlockProps) {
  const today = useLocalDay().from
  const [kind, setKind] = useState<PeriodKind>('3d')
  const [offset, setOffset] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const period = periodRange(kind, offset, today)
  const query = useIllnessChart(subject, toRequest(period), !free)

  if (free || (query.error instanceof IllnessLogApiError && query.error.kind === 'plan_required')) return <LockedCard desktop={desktop} onViewPlans={onViewPlans} />
  const cardClass = `${card} flex flex-col ${desktop ? 'gap-4 p-6' : 'gap-3 p-4'}`
  if (query.isError && !query.data)
    return (
      <section aria-label={ILLNESS.chartTitle} className={`${cardClass} items-start`}>
        <p className="text-[15px] text-body">{ILLNESS.chartFailed}</p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-11 cursor-pointer text-[15px] font-extrabold text-action hover:underline">
          {ILLNESS.retry}
        </button>
      </section>
    )
  const data = query.data
  if (!data)
    return (
      <section aria-label={ILLNESS.chartLoading} aria-busy="true" className={cardClass}>
        <p className="text-[15px] text-body">{ILLNESS.chartLoading}</p>
      </section>
    )

  const range = period ?? (data.first && data.last ? allRange(data.first, data.last) : null)
  const points = data.points
  const found = chosen == null ? -1 : points.findIndex((p) => p.id === chosen)
  const selected = points.length === 0 ? null : found >= 0 ? found : points.length - 1
  const point = selected == null ? null : points[selected]
  const choose = (i: number) => setChosen(points[i]?.id ?? null)
  const change = (next: PeriodKind) => {
    setKind(next)
    setOffset(0)
    setChosen(null)
  }

  const periods = (
    <div role="group" aria-label={ILLNESS.chartPeriods} className="flex flex-wrap gap-2">
      {PERIOD_KINDS.map((k) => {
        const on = kind === k
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => change(k)}
            className={`min-h-11 cursor-pointer rounded-full border-[1.5px] text-[15px] ${desktop ? 'px-[18px]' : 'px-4'} ${on ? `${selectedFill} font-extrabold` : 'border-hint-border bg-surface font-bold text-action'}`}
          >
            {PERIOD_LABELS[k]}
          </button>
        )
      })}
    </div>
  )
  const arrow = (label: string, glyph: string, disabled: boolean, run: () => void) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={run} className={arrowClass}>
      {glyph}
    </button>
  )
  const periodNav = (
    <div className="flex items-center gap-2">
      {kind !== 'all' && arrow(ILLNESS.chartPrevious, '‹', !range || !hasEarlier(data.first, range.from), () => setOffset((o) => o + 1))}
      {range && <span className="min-w-[96px] text-center text-[15px] font-extrabold text-ink tabular-nums">{rangeText(range.from, range.to)}</span>}
      {kind !== 'all' && arrow(ILLNESS.chartNext, '›', offset === 0, () => setOffset((o) => o - 1))}
    </div>
  )
  const reading = point ? (
    <div aria-live="polite" className="flex items-center gap-2">
      {arrow(ILLNESS.readingPrevious, '‹', selected === 0, () => selected != null && choose(selected - 1))}
      <span className={`min-w-0 flex-1 text-center font-extrabold text-ink tabular-nums ${desktop ? 'text-[18px]' : 'text-[16px]'}`}>{pointReading(point)}</span>
      {arrow(ILLNESS.readingNext, '›', selected === points.length - 1, () => selected != null && choose(selected + 1))}
    </div>
  ) : (
    <p className={`rounded-[14px] border border-hint-border bg-hint px-4 py-3.5 font-semibold text-ink ${desktop ? 'text-[16px]' : 'text-[15px]'}`}>{ILLNESS.chartEmpty}</p>
  )

  return (
    <section aria-label={ILLNESS.chartTitle} className={cardClass}>
      <h2 className={`font-extrabold text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{ILLNESS.chartTitle}</h2>
      {desktop ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          {periods}
          {periodNav}
        </div>
      ) : (
        <>
          {periods}
          {periodNav}
        </>
      )}
      {reading}
      {range && point && <TemperatureChart desktop={desktop} points={points} range={range} kind={kind} selected={selected} onPick={choose} name={chartName(points.length, range.from, range.to)} />}
    </section>
  )
}
