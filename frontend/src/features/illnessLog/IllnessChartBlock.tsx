import { useState } from 'react'
import type { Subject } from '../../shared/subject'
import { useLocalDay } from '../../shared/useLocalDay'
import { IllnessLogApiError } from './api'
import { allRange, chartName, hasEarlier, periodRange, selectedIndex, toRequest, type PeriodKind } from './chartLogic'
import { ChartFailed, ChartLoading, LockedCard, PeriodControls, PeriodNav, PeriodTabs, Reading } from './ChartParts'
import { cardClassOf } from './chartStyles'
import { useIllnessChart } from './hooks'
import { ILLNESS } from './illnessLogText'
import { TemperatureChart } from './TemperatureChart'

interface IllnessChartBlockProps {
  subject: Subject
  /** The plan of what the log belongs to is the free one: nothing is asked. */
  free: boolean
  desktop: boolean
  onViewPlans: () => void
}

const isPlanRefusal = (error: unknown) => error instanceof IllnessLogApiError && error.kind === 'plan_required'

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

  if (free || isPlanRefusal(query.error)) return <LockedCard desktop={desktop} onViewPlans={onViewPlans} />
  const data = query.data
  if (query.isError && !data) return <ChartFailed desktop={desktop} onRetry={() => void query.refetch()} />
  if (!data) return <ChartLoading desktop={desktop} />

  const range = period ?? (data.first && data.last ? allRange(data.first, data.last) : null)
  const points = data.points
  const selected = selectedIndex(points, chosen)
  const choose = (i: number) => setChosen(points[i]?.id ?? null)
  const change = (next: PeriodKind) => {
    setKind(next)
    setOffset(0)
    setChosen(null)
  }

  return (
    <section aria-label={ILLNESS.chartTitle} className={cardClassOf(desktop)}>
      <h2 className={`font-extrabold text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{ILLNESS.chartTitle}</h2>
      <PeriodControls desktop={desktop}>
        <PeriodTabs kind={kind} desktop={desktop} onChange={change} />
        <PeriodNav
          kind={kind}
          range={range}
          canGoEarlier={!!range && hasEarlier(data.first, range.from)}
          canGoLater={offset > 0}
          onEarlier={() => setOffset((o) => o + 1)}
          onLater={() => setOffset((o) => o - 1)}
        />
      </PeriodControls>
      <Reading points={points} selected={selected} desktop={desktop} onChoose={choose} />
      {range && selected !== null && (
        <TemperatureChart desktop={desktop} points={points} range={range} kind={kind} selected={selected} onPick={choose} name={chartName(points.length, range.from, range.to)} />
      )}
    </section>
  )
}
