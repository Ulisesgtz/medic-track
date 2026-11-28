import { useState } from 'react'
import type { Subject } from '../../shared/subject'
import { useLocalDay } from '../../shared/useLocalDay'
import { IllnessLogApiError } from './api'
import { chartName, hasEarlier, periodRange, rangeOf, selectedIndex, toRequest, type PeriodKind, type Range } from './chartLogic'
import { ChartFailed, ChartLoading, LockedCard, PeriodControls, PeriodNav, PeriodTabs, Reading } from './ChartParts'
import { cardClassOf } from './chartStyles'
import { useIllnessChart } from './hooks'
import { ILLNESS } from './illnessLogText'
import { TemperatureChart } from './TemperatureChart'
import type { IllnessChart } from './types'

interface IllnessChartBlockProps {
  subject: Subject
  /** The plan of what the log belongs to is the free one: nothing is asked. */
  free: boolean
  /** The account has loaded, so `free` is the real plan: until then nothing is asked (the paid plan's chart is not for a free plan). */
  planKnown?: boolean
  desktop: boolean
  onViewPlans: () => void
}

const isPlanRefusal = (error: unknown) => error instanceof IllnessLogApiError && error.kind === 'plan_required'

/**
 * The temperature chart of the bitácora (specs/082 US2): the period tabs (3 días · 7 días · 30 días · Todo) with ‹ › to earlier
 * periods, a fixed reading of the chosen temperature with ‹ › between the points, and the drawing. It only places what was written.
 * The free plan sees the plan card instead and the app does not ask the server for the data (which would refuse it anyway).
 */
export function IllnessChartBlock({ subject, free, planKnown = true, desktop, onViewPlans }: IllnessChartBlockProps) {
  const today = useLocalDay().from
  const [kind, setKind] = useState<PeriodKind>('3d')
  const [offset, setOffset] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const period = periodRange(kind, offset, today)
  const query = useIllnessChart(subject, toRequest(period), planKnown && !free)

  if (free || isPlanRefusal(query.error)) return <LockedCard desktop={desktop} onViewPlans={onViewPlans} />
  if (!planKnown) return <ChartLoading desktop={desktop} />
  const data = query.data
  if (query.isError && !data) return <ChartFailed desktop={desktop} onRetry={() => void query.refetch()} />
  if (!data) return <ChartLoading desktop={desktop} />

  const change = (next: PeriodKind) => {
    setKind(next)
    setOffset(0)
    setChosen(null)
  }
  return (
    <ChartView
      data={data}
      desktop={desktop}
      kind={kind}
      period={period}
      canGoLater={offset > 0}
      chosen={chosen}
      onChoose={setChosen}
      onChangeKind={change}
      onEarlier={() => setOffset((o) => o + 1)}
      onLater={() => setOffset((o) => o - 1)}
    />
  )
}

interface ChartViewProps {
  data: IllnessChart
  desktop: boolean
  kind: PeriodKind
  period: Range | null
  canGoLater: boolean
  chosen: string | null
  onChoose: (id: string | null) => void
  onChangeKind: (kind: PeriodKind) => void
  onEarlier: () => void
  onLater: () => void
}

/** The answered chart: the tabs, the period's arrows, the reading and the drawing. */
function ChartView({ data, desktop, kind, period, canGoLater, chosen, onChoose, onChangeKind, onEarlier, onLater }: ChartViewProps) {
  const range = rangeOf(period, data.first, data.last)
  const points = data.points
  const selected = selectedIndex(points, chosen)
  const choose = (i: number) => onChoose(points[i]?.id ?? null)
  return (
    <section aria-label={ILLNESS.chartTitle} className={cardClassOf(desktop)}>
      <h2 className={`font-extrabold text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{ILLNESS.chartTitle}</h2>
      <PeriodControls desktop={desktop}>
        <PeriodTabs kind={kind} desktop={desktop} onChange={onChangeKind} />
        <PeriodNav kind={kind} range={range} canGoEarlier={!!range && hasEarlier(data.first, range.from)} canGoLater={canGoLater} onEarlier={onEarlier} onLater={onLater} />
      </PeriodControls>
      <Reading points={points} selected={selected} desktop={desktop} onChoose={choose} />
      {range && selected !== null && (
        <TemperatureChart desktop={desktop} points={points} range={range} kind={kind} selected={selected} onPick={choose} name={chartName(points.length, range.from, range.to)} />
      )}
    </section>
  )
}
