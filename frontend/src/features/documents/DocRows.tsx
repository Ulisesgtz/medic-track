import { Link } from 'react-router-dom'
import { formatDateShortNoPad } from '../../shared/date'
import { Chevron, DocTypeIcon } from './DocTypeIcon'
import { TYPE_NAMES, attachmentsLine, typeDateLine } from './documentText'
import type { DocumentSummary } from './types'

/** The card that holds a list of rows: white, radius 22, the mock's shadow, rows cut by a hairline. */
export const rowsCard =
  'overflow-hidden rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'
const rowBorder = (first: boolean) => (first ? '' : 'border-t border-hint-edge')

/** The 44 px square with the type's icon (decorative: the type is written next to it). */
export function IconBox({ type }: { type: DocumentSummary['type'] }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-11 flex-none items-center justify-center rounded-xl border-[1.5px] border-hint-edge bg-hint text-action"
    >
      <DocTypeIcon type={type} />
    </span>
  )
}

/** A document in the phone's list and in the child's detail: icon, title, «Tipo · fecha», «1 archivo · 1 liga», chevron. */
export function DocRow({
  doc,
  to,
  first,
  minHeight,
}: {
  doc: DocumentSummary
  to: string
  first: boolean
  minHeight: 68 | 72
}) {
  const line = attachmentsLine(doc.fileCount, doc.linkCount)
  return (
    <Link
      to={to}
      className={`flex items-center gap-3 px-4 py-2.5 hover:bg-hint ${rowBorder(first)}`}
      style={{ minHeight }}
    >
      <IconBox type={doc.type} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[16px] font-extrabold leading-[normal] text-ink">{doc.title}</span>
        <span className="text-[14px] leading-[normal] text-body">
          {typeDateLine(doc.type, doc.studyDate)}
        </span>
        {line && <span className="text-[13px] font-bold leading-[normal] text-muted">{line}</span>}
      </span>
      <Chevron />
    </Link>
  )
}

const GRID = 'grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_130px_160px_20px] gap-x-4'

/** The web's column heads: «Documento · Tipo · Fecha · Adjuntos». */
export function TableHead() {
  return (
    <div className={`${GRID} px-5 text-[13px] font-bold leading-[normal] text-muted`}>
      <span>Documento</span>
      <span>Tipo</span>
      <span>Fecha</span>
      <span>Adjuntos</span>
      <span />
    </div>
  )
}

/** A document in the web's table. */
export function DocTableRow({
  doc,
  to,
  first,
}: {
  doc: DocumentSummary
  to: string
  first: boolean
}) {
  return (
    <Link
      to={to}
      className={`${GRID} min-h-[68px] items-center px-5 py-2 hover:bg-hint ${rowBorder(first)}`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <IconBox type={doc.type} />
        <span className="text-[16px] font-extrabold leading-[normal] text-ink">{doc.title}</span>
      </span>
      <span className="text-[15px] leading-[normal] text-body">{TYPE_NAMES[doc.type]}</span>
      <span className="text-[15px] font-bold leading-[normal] text-ink">
        {formatDateShortNoPad(doc.studyDate)}
      </span>
      <span className="text-[14px] font-bold leading-[normal] text-muted">
        {attachmentsLine(doc.fileCount, doc.linkCount)}
      </span>
      <Chevron />
    </Link>
  )
}
