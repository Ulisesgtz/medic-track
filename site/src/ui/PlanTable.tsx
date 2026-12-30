import { cn } from './cn.ts'

export type PlanCell = 'included' | 'excluded' | string

export interface PlanRow {
  feature: string
  free: PlanCell
  full: PlanCell
}

/** «Incluido» (palomita) y «No incluido» (guion): siempre con su texto, nunca solo por color. */
const MARKS = {
  included: { text: 'Incluido', color: 'text-ink', stroke: 'stroke-confirmed', d: 'M5 12.5l4.5 4.5L19 7.5' },
  excluded: { text: 'No incluido', color: 'text-copy', stroke: 'stroke-copy-muted', d: 'M6 12h12' },
}

function Value({ value }: { value: PlanCell }) {
  if (value !== 'included' && value !== 'excluded') return <span className="font-extrabold">{value}</span>
  const { text, color, stroke, d } = MARKS[value]
  return (
    <span className={cn('flex items-center gap-1 tab:gap-[9px]', color)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-[22px] w-[17px] flex-none tab:w-[22px]">
        <path d={d} className={cn('fill-none [stroke-linecap:round] [stroke-linejoin:round]', stroke)} strokeWidth="3" />
      </svg>
      <span className="min-w-0">{text}</span>
    </span>
  )
}

/** En teléfono las columnas se aprietan para caber en 390 px sin desplazarse. */
const CELL = 'pl-2 text-left [overflow-wrap:anywhere] first:pl-0 tab:px-[18px] tab:first:pl-0'
const HEAD = 'border-b-[3px] border-ink py-[18px] align-bottom font-display text-lg leading-[1.1] font-normal tab:text-2xl'
const BODY = 'pr-1 border-b-2 border-hint-border py-3.5 text-[15px] leading-[1.3]'
const FOOT = 'pr-1 py-5 text-[15px] font-extrabold tab:text-[19px]'
/** La columna del Plan completo. */
const FULL = 'bg-hint'

/**
 * La comparación de planes: una tabla real, con encabezados de columna (`scope="col"`) y de fila (`scope="row"`).
 */
export function PlanTable({
  rows,
  price,
  label = 'Comparación de planes',
}: {
  rows: PlanRow[]
  /** La última fila (el precio de cada plan). */
  price?: { label: string; free: string; full: string }
  label?: string
}) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-ink">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          <th scope="col" className={cn(CELL, HEAD, 'w-1/2')}>
            Función
          </th>
          <th scope="col" className={cn(CELL, HEAD, 'w-1/4')}>
            Gratis
          </th>
          <th scope="col" className={cn(CELL, HEAD, FULL, 'w-1/4')}>
            Plan completo
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.feature}>
            <th scope="row" className={cn(CELL, BODY, 'font-semibold tab:text-lg')}>
              {row.feature}
            </th>
            <td className={cn(CELL, BODY, 'align-middle tab:text-[17px]')}>
              <Value value={row.free} />
            </td>
            <td className={cn(CELL, BODY, FULL, 'align-middle tab:text-[17px]')}>
              <Value value={row.full} />
            </td>
          </tr>
        ))}
      </tbody>
      {price && (
        <tfoot>
          <tr>
            <th scope="row" className={cn(CELL, FOOT)}>
              {price.label}
            </th>
            <td className={cn(CELL, FOOT)}>{price.free}</td>
            <td className={cn(CELL, FOOT, FULL)}>{price.full}</td>
          </tr>
        </tfoot>
      )}
    </table>
  )
}
