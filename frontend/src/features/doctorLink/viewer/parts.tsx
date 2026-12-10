import type { ReactNode } from 'react'
import { DL } from '../doctorLinkText'
import { hasText } from './format'
import { useViewerDesktop } from './useViewerDesktop'

const T = DL.viewer

/** The look of the doctor's reading (Claude Design, specs/105-liga-del-pediatra/referencia/vista-del-medico.dc.html): white cards on the
 * canvas, and on paper the same words with no fills, no shadows and thin rules. Colors are only brand and structure (Principio I). */

const LABEL =
  'print:break-after-avoid text-[13px] leading-[1.3] font-bold text-ink-soft print:leading-[normal] print:text-print-muted'
const LABEL_PLAIN = 'text-[13px] leading-[normal] font-bold text-ink-soft print:text-print-muted'
const VALUE =
  'text-base leading-[1.45] font-medium text-body print:text-sm print:leading-[1.4] print:text-black'
const UNSET =
  'text-base leading-[1.45] font-medium text-muted print:text-sm print:leading-[1.4] print:text-black'

/** A value, or «Sin anotar» when the family wrote none. */
export function Value({ children, strong = false }: { children?: ReactNode; strong?: boolean }) {
  if (!hasText(children)) return <span className={UNSET}>{T.unset}</span>
  return (
    <span
      className={
        strong
          ? 'text-base leading-[normal] font-bold text-ink print:text-sm print:leading-[1.4] print:text-black'
          : `${VALUE} break-words whitespace-pre-line`
      }
    >
      {children}
    </span>
  )
}

/** A label over its value (the mock's «Tipo de sangre / A+»). */
export function Pair({
  label,
  children,
  strong,
}: {
  label: string
  children?: ReactNode
  strong?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-[3px] print:gap-px">
      <span className={LABEL}>{label}</span>
      <Value strong={strong}>{children}</Value>
    </div>
  )
}

/** A label over a column of things (allergies, conditions…). */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 print:gap-px">
      <span className={LABEL_PLAIN}>{label}</span>
      {children}
    </div>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className={LABEL}>{children}</span>
}

/** The white card of a section or of one consultation; on paper, only the content. */
export function Card({
  children,
  className = '',
  labelledBy,
}: {
  children: ReactNode
  className?: string
  labelledBy?: string
}) {
  const desktop = useViewerDesktop()
  const size = desktop ? 'gap-[18px] rounded-[22px] p-[22px]' : 'gap-3.5 rounded-[20px] p-5'
  return (
    <section
      aria-labelledby={labelledBy}
      className={`flex flex-col bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)] ${size} print:gap-1.5 print:rounded-none print:bg-transparent print:p-0 print:shadow-none ${className}`}
    >
      {children}
    </section>
  )
}

export function CardTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="text-xl leading-tight font-black tracking-[-0.01em] text-ink print:col-span-full print:break-after-avoid print:border-b-[1.5px] print:border-black print:pb-1 print:text-[17px] print:leading-normal print:tracking-normal print:text-black"
    >
      {children}
    </h2>
  )
}

/** A div with a fixed look: the pieces of the soft grouping differ only in their classes. */
const styled = (base: string) =>
  function Styled({ children, className = '' }: { children: ReactNode; className?: string }) {
    return <div className={`${base} ${className}`}>{children}</div>
  }

/** The soft grouping (hint fill, thin cyan border) that holds rows; on paper, a rule above and the rows' own rules. */
export const SoftBox = styled(
  'rounded-2xl border border-hint-border bg-hint print:rounded-none print:border-x-0 print:border-b-0 print:border-black print:bg-transparent',
)

export const SoftRow = styled(
  'flex flex-col gap-1 border-b border-hint-border px-3.5 py-3 last:border-b-0 print:gap-0.5 print:border-print-rule print:px-0 print:py-1.5 print:break-inside-avoid',
)

export interface Column {
  label: string
  /** Width of the column on screen, as the mock gives it. */
  width: string
}

const HEAD =
  'bg-hint px-3.5 py-2.5 text-left text-[13px] leading-[normal] font-bold text-ink-soft border-b border-hint-border print:bg-transparent print:px-2 print:py-[5px] print:text-print-muted print:border-black'
const CELL =
  'px-3.5 py-3 align-top text-base leading-[1.4] wrap-anywhere border-b border-hint-edge print:border-print-rule print:px-2 print:py-1.5 print:text-sm print:text-black'

/** The web's table of a section (cartilla, crecimiento): the first cell of each row is the row's name. */
export function DataTable({ columns, rows }: { columns: Column[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-hint-border print:rounded-none print:border-0">
      <table className="w-full table-fixed border-collapse tabular-nums">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col" style={{ width: c.width }} className={HEAD}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr
              key={i}
              className="break-inside-avoid last:[&>td]:border-b-0 print:last:[&>td]:border-b"
            >
              {cells.map((cell, j) => (
                <td
                  key={j}
                  className={`${CELL} ${j === 0 ? 'font-bold text-ink print:text-black' : 'font-medium text-body'}`}
                >
                  {hasText(cell) ? (
                    cell
                  ) : (
                    <span className="text-muted print:text-black">{T.unset}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The phone's list of a section: one soft grouping per row, its name and the pairs label / value. */
export function PairList({
  items,
}: {
  items: { title: string; pairs: { label: string; value: ReactNode }[] }[]
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((item, i) => (
        <SoftBox key={i}>
          <div className="flex flex-col gap-2 px-3.5 py-3 print:break-inside-avoid print:px-0 print:py-1.5">
            <span className="text-base leading-[1.3] font-extrabold text-ink print:text-sm print:text-black">
              {item.title}
            </span>
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-2">
              {item.pairs.map((p) => (
                <Pair key={p.label} label={p.label}>
                  {p.value}
                </Pair>
              ))}
            </div>
          </div>
        </SoftBox>
      ))}
    </div>
  )
}

/** A section's card with its title; chosen but empty it says «Sin registros» (the section was chosen, so it is not left out). */
export function SectionCard({
  id,
  title,
  empty,
  children,
  className,
}: {
  id: string
  title: string
  empty: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <Card labelledBy={id} className={`print:mt-3.5 print:break-inside-avoid ${className ?? ''}`}>
      <CardTitle id={id}>{title}</CardTitle>
      {empty ? (
        <p className="text-base leading-[1.45] font-medium text-muted print:text-sm print:text-black">
          {T.empty}
        </p>
      ) : (
        children
      )}
    </Card>
  )
}
