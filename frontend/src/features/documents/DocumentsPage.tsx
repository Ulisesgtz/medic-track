import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatDateShortNoPad } from '../../shared/date'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { selectedFill } from '../../shared/ui/selection'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { DocTypeIcon } from './DocTypeIcon'
import { DOCS, TYPE_NAMES, attachmentsLine, countLine, typeDateLine } from './documentText'
import { useDocuments } from './hooks'
import { filterByType, groupByYear, typeCounts } from './listModel'
import type { DocumentSummary, DocumentType } from './types'
import { useDocumentScope } from './useDocumentScope'

const card = 'rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'
const chip =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[1.5px] px-4 text-[15px] font-bold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

interface FilterProps {
  docs: DocumentSummary[]
  value: DocumentType | null
  onChange: (type: DocumentType | null) => void
}

/** «Todos (12)» and a chip per type that has documents, with its count: toggles (`aria-pressed`), the chosen one in the action blue. */
function DocTypeFilter({ docs, value, onChange }: FilterProps) {
  const counts = typeCounts(docs)
  const item = (key: string, label: string, type: DocumentType | null) => (
    <button key={key} type="button" aria-pressed={value === type} onClick={() => onChange(value === type ? null : type)} className={`${chip} ${value === type ? selectedFill : 'border-field-edge bg-surface text-ink hover:border-action hover:bg-hint'}`}>
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
      {item('all', `${DOCS.all} (${docs.length})`, null)}
      {counts.map((c) => item(c.type, `${TYPE_NAMES[c.type]} (${c.count})`, c.type))}
    </div>
  )
}

function PhoneRow({ doc, to }: { doc: DocumentSummary; to: string }) {
  const line = attachmentsLine(doc.fileCount, doc.linkCount)
  return (
    <li>
      <Link to={to} className={`${card} flex items-center gap-3 px-4 py-3.5 hover:bg-hint`}>
        <span aria-hidden="true" className="flex size-11 flex-none items-center justify-center rounded-xl bg-hint text-action">
          <DocTypeIcon type={doc.type} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[16px] font-extrabold text-ink">{doc.title}</span>
          <span className="text-[13px] text-body">{typeDateLine(doc.type, doc.studyDate)}</span>
          {(doc.place || line) && <span className="truncate text-[13px] text-body">{[doc.place, line].filter(Boolean).join(' · ')}</span>}
        </span>
        <span aria-hidden="true" className="text-[18px] font-extrabold text-action">
          ›
        </span>
      </Link>
    </li>
  )
}

function PhoneList({ docs, basePath }: { docs: DocumentSummary[]; basePath: string }) {
  return (
    <div className="flex flex-col gap-4">
      {groupByYear(docs).map((g) => (
        <section key={g.year} aria-label={g.year} className="flex flex-col gap-2">
          <h2 className="text-[13px] font-extrabold tracking-[0.08em] text-action uppercase">{g.year}</h2>
          <ul className="flex flex-col gap-2.5">
            {g.documents.map((d) => (
              <PhoneRow key={d.id} doc={d} to={`${basePath}/${d.id}`} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function WebTable({ docs, basePath }: { docs: DocumentSummary[]; basePath: string }) {
  const th = 'px-4 py-3 text-left text-[12px] font-extrabold tracking-[0.08em] text-body uppercase'
  return (
    <div className={`${card} overflow-hidden`}>
      <table className="w-full border-collapse text-[15px]">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={th}>
              Documento
            </th>
            <th scope="col" className={th}>
              Tipo
            </th>
            <th scope="col" className={th}>
              Fecha
            </th>
            <th scope="col" className={th}>
              Adjuntos
            </th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id} className="border-b border-line last:border-b-0">
              <td className="px-4 py-3">
                <Link to={`${basePath}/${d.id}`} className="font-extrabold text-ink hover:underline">
                  {d.title}
                </Link>
                {d.place && <div className="text-[13px] text-body">{d.place}</div>}
              </td>
              <td className="px-4 py-3 text-body">{TYPE_NAMES[d.type]}</td>
              <td className="px-4 py-3 text-body">{formatDateShortNoPad(d.studyDate)}</td>
              <td className="px-4 py-3 text-body">{attachmentsLine(d.fileCount, d.linkCount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * `/children/:childId/documentos` (specs/103 US1): every document, from the most recent, with a filter by type. Any plan sees the whole
 * list; «Agregar documento» is for who can write and, when the plan does not allow adding, opens the plan notice instead. The phone
 * groups by year and the web draws a table (two designs, never mixed). It lists titles and kinds; it never reads a file.
 */
export function DocumentsPage() {
  const scope = useDocumentScope()
  const { isDesktop } = useSidebarSession()
  const navigate = useNavigate()
  const variant = isDesktop ? 'desktop' : 'phone'
  const query = useDocuments(scope.subject ?? { kind: 'child', childId: '' }, !!scope.subject)
  const [type, setType] = useState<DocumentType | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const data = query.data
  const docs = data?.documents ?? []
  const shown = filterByType(docs, type)

  const addClass = `${pageHeaderButton('primary', variant, { tall: true })} ${isDesktop ? '' : 'w-full'}`
  const add = data?.canWrite ? (
    data.planAllowsAdd ? (
      <Link to={`${scope.basePath}/nuevo`} className={addClass}>
        {DOCS.addPlus}
      </Link>
    ) : (
      <span className="flex flex-col items-start gap-1.5">
        <button type="button" onClick={() => setPlanOpen(true)} className={`${pageHeaderButton('secondary', variant, { tall: true })} ${isDesktop ? '' : 'w-full'}`}>
          {DOCS.addPlus}
        </button>
        <span className="rounded-full bg-hint px-2.5 py-0.5 text-[12px] font-extrabold text-action">{DOCS.planMark}</span>
      </span>
    )
  ) : undefined

  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={scope.backLabel}
      backTo={scope.backTo}
      title={DOCS.title}
      subtitle={data ? `${scope.subtitle ?? ''}${scope.subtitle ? ' · ' : ''}${countLine(docs.length)}` : scope.subtitle}
      actions={add}
      state={query.isError ? 'error' : query.isPending || !scope.subject ? 'loading' : undefined}
      errorWhat={DOCS.loadFailed}
      onRetry={() => void query.refetch()}
    >
      {data && docs.length === 0 && (
        <section aria-label={DOCS.title} className={`${card} flex flex-col gap-2 p-5`}>
          <p className="text-[16px] font-extrabold text-ink">{DOCS.emptyTitle}</p>
          <p className="text-[15px] leading-normal text-body">{DOCS.emptyText(scope.name ?? 'tu hijo')}</p>
        </section>
      )}
      {data && docs.length > 0 && (
        <>
          <DocTypeFilter docs={docs} value={type} onChange={setType} />
          {shown.length === 0 ? (
            <p className="text-[15px] font-bold text-ink">{DOCS.noMatches}</p>
          ) : isDesktop ? (
            <WebTable docs={shown} basePath={scope.basePath} />
          ) : (
            <PhoneList docs={shown} basePath={scope.basePath} />
          )}
          {!data.canWrite && <p className="text-[13px] leading-normal text-body">{DOCS.caregiver}</p>}
        </>
      )}
      {planOpen && <FreemiumLimitModal reason="documents" onStayFree={() => setPlanOpen(false)} onViewPlans={() => navigate('/planes')} />}
    </RoutinePageFrame>
  )
}
