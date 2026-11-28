import type { MouseEvent } from 'react'
import { nearestIndex } from '../growth/chartModel'
import { tempAxis, timeTicks, type PeriodKind, type Range } from './chartLogic'
import type { ChartPoint } from './types'

interface TemperatureChartProps {
  desktop: boolean
  /** In order of time, already the ones of the period. */
  points: ChartPoint[]
  range: Range
  kind: PeriodKind
  selected: number | null
  onPick: (index: number) => void
  name: string
}

const SIZES = {
  phone: { W: 316, H: 240, L: 38, R: 14, T: 26, B: 44, fs: 12, line: 2.5, r: 5 },
  desktop: { W: 854, H: 300, L: 46, R: 20, T: 28, B: 46, fs: 13, line: 3, r: 6 },
}

/**
 * The temperatures written down, as points in time joined by one line (specs/082, research R12). An own SVG like the growth chart: a
 * neutral grid, an axis that fits what was written, the marks of time, one color (`action`) and the chosen point ringed. There is no
 * reference line, band, zone or label anywhere: the chart only places what the family wrote (Principio I).
 */
export function TemperatureChart({ desktop, points, range, kind, selected, onPick, name }: TemperatureChartProps) {
  const l = desktop ? SIZES.desktop : SIZES.phone
  const plotW = l.W - l.L - l.R
  const plotH = l.H - l.T - l.B
  const bottom = l.T + plotH
  const axis = tempAxis(points.map((p) => p.temperature))
  const t0 = range.from.getTime()
  const span = range.to.getTime() - t0
  const x = (ms: number) => l.L + Math.min(1, Math.max(0, (ms - t0) / span)) * plotW
  const y = (v: number) => l.T + (1 - (v - axis.min) / (axis.max - axis.min)) * plotH
  const xs = points.map((p) => x(new Date(p.recordedAt).getTime()))
  const ys = points.map((p) => y(p.temperature))
  const chosen = selected != null && selected < points.length ? selected : null

  const pick = (e: MouseEvent<SVGRectElement>) => {
    if (points.length === 0) return
    const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
    const at = box && box.width > 0 ? ((e.clientX - box.left) * l.W) / box.width : e.clientX
    onPick(nearestIndex(xs, at))
  }

  const geo = { l, plotW, bottom, x, y }

  return (
    <svg viewBox={`0 0 ${l.W} ${l.H}`} role="img" aria-label={name} className="block h-auto w-full font-sans" style={{ maxWidth: l.W }}>
      <Axes geo={geo} ticks={axis.ticks} />
      <TimeMarks geo={geo} range={range} kind={kind} desktop={desktop} />
      <Series geo={geo} points={points} xs={xs} ys={ys} chosen={chosen} />
      <rect data-testid="chart-hit" x={l.L} y={l.T} width={plotW} height={plotH} fill="transparent" className="cursor-pointer" onClick={pick} />
    </svg>
  )
}

type Layout = (typeof SIZES)['phone']
interface Geo {
  l: Layout
  plotW: number
  bottom: number
  x: (ms: number) => number
  y: (v: number) => number
}

/** The neutral grid, the numbers of the axis, «°C» and the baseline. */
function Axes({ geo, ticks }: { geo: Geo; ticks: number[] }) {
  const { l, plotW, bottom, y } = geo
  return (
    <>
      <g>
        {ticks.map((v) => (
          <line key={v} x1={l.L} x2={l.L + plotW} y1={y(v)} y2={y(v)} className="stroke-grid" strokeWidth={1} />
        ))}
      </g>
      <g>
        {ticks.map((v) => (
          <text key={v} x={l.L - 8} y={y(v) + l.fs * 0.35} textAnchor="end" fontSize={l.fs} fontWeight={600} className="fill-muted">
            {String(v)}
          </text>
        ))}
      </g>
      <text x={l.L - 8} y={l.T - 12} textAnchor="end" fontSize={l.fs} fontWeight={800} className="fill-body">
        °C
      </text>
      <line x1={l.L} x2={l.L + plotW} y1={bottom} y2={bottom} className="stroke-curve" strokeWidth={1} />
    </>
  )
}

function TimeMarks({ geo, range, kind, desktop }: { geo: Geo; range: Range; kind: PeriodKind; desktop: boolean }) {
  const { l, bottom, x } = geo
  return (
    <g>
      {timeTicks(range.from, range.to, kind, desktop).map((t) => (
        <g key={`${t.at}-${t.label}`}>
          <line x1={x(t.at)} x2={x(t.at)} y1={bottom} y2={bottom + (t.day ? 8 : 4)} className="stroke-curve" strokeWidth={1} />
          <text
            x={x(t.at)}
            y={bottom + (t.day ? l.fs + 10 : l.fs + 6)}
            textAnchor="middle"
            fontSize={t.day ? l.fs : l.fs - 2}
            fontWeight={t.day ? 800 : 600}
            className={t.day ? 'fill-body' : 'fill-muted'}
          >
            {t.label}
          </text>
        </g>
      ))}
    </g>
  )
}

/** The line, the points and the chosen one ringed. */
function Series({ geo, points, xs, ys, chosen }: { geo: Geo; points: ChartPoint[]; xs: number[]; ys: number[]; chosen: number | null }) {
  const { l, bottom } = geo
  return (
    <>
      {points.length > 1 && (
        <polyline points={xs.map((px, i) => `${px},${ys[i]}`).join(' ')} fill="none" className="stroke-action" strokeWidth={l.line} strokeLinejoin="round" strokeLinecap="round" />
      )}
      <g data-testid="temperature-points">
        {points.map((p, i) => (i === chosen ? null : <circle key={p.id} cx={xs[i]} cy={ys[i]} r={l.r} className="fill-action stroke-surface" strokeWidth={2} />))}
      </g>
      {chosen !== null && (
        <g data-testid="chosen-point">
          <line x1={xs[chosen]} x2={xs[chosen]} y1={l.T} y2={bottom} className="stroke-action" strokeWidth={1} strokeDasharray="3 4" />
          <circle cx={xs[chosen]} cy={ys[chosen]} r={l.r + 3} className="fill-surface stroke-action" strokeWidth={3} />
          <circle cx={xs[chosen]} cy={ys[chosen]} r={l.r - 1.5} className="fill-action" />
        </g>
      )}
    </>
  )
}
