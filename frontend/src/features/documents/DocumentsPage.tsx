import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { selectedFill } from '../../shared/ui/selection'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { useConnectivity } from '../../shared/offline/connectivity'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { needsConnection, showsLoadError } from '../../shared/offline/queryView'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { DocRow, DocTableRow, TableHead, rowsCard } from './DocRows'
import { DOCS, TYPE_NAMES, countLine } from './documentText'
import { useDocuments } from './hooks'
import { filterByType, groupByYear, typeCounts } from './listModel'
import type { DocumentSummary, DocumentType } from './types'
import { useDocumentScope } from './useDocumentScope'

const chip =
  'inline-flex min-h-11 flex-none cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] px-4 text-[15px] leading-[normal] font-extrabold whitespace-nowrap transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

interface FilterProps {
  docs: DocumentSummary[]
  value: DocumentType | null
  desktop: boolean
  onChange: (type: DocumentType | null) => void
}

/** «Todos 12» and a chip per type that has documents, with its count: toggles (`aria-pressed`), the chosen one in the action blue. One scrolling row on the phone, wrapping on the web. */
function DocTypeFilter({ docs, value, desktop, onChange }: FilterProps) {
  const counts = typeCounts(docs)
  const item = (key: string, label: string, count: number, type: DocumentType | null) => (
    <button
      key={key}
      type="button"
      aria-pressed={value === type}
      onClick={() => onChange(value === type ? null : type)}
      className={`${chip} ${value === type ? selectedFill : 'border-hint-border bg-surface text-ink hover:bg-hint'}`}
    >
      {label} <span className="font-bold opacity-90">{count}</span>
    </button>
  )
  return (
    <div
      role="group"
      aria-label="Filtrar por tipo"
      className={desktop ? 'flex flex-wrap gap-2' : '-mx-5 flex gap-2 overflow-x-auto px-5 pb-1'}
    >
      {item('all', DOCS.all, docs.length, null)}
      {counts.map((c) => item(c.type, TYPE_NAMES[c.type], c.count, c.type))}
    </div>
  )
}

/** A year's heading («2026» and how many) over its card of rows. */
function YearGroup({
  year,
  count,
  children,
}: {
  year: string
  count: number
  children: ReactNode
}) {
  return (
    <section aria-label={year} className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2.5">
        <h2 className="text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink">
          {year}
        </h2>
        <span className="text-[13px] leading-[normal] font-bold text-muted">{count}</span>
      </div>
      <div className={rowsCard}>{children}</div>
    </section>
  )
}

function Years({
  docs,
  basePath,
  desktop,
}: {
  docs: DocumentSummary[]
  basePath: string
  desktop: boolean
}) {
  return (
    <>
      {desktop && <TableHead />}
      {groupByYear(docs).map((g) => (
        <YearGroup key={g.year} year={g.year} count={g.documents.length}>
          {g.documents.map((d, i) =>
            desktop ? (
              <DocTableRow key={d.id} doc={d} to={`${basePath}/${d.id}`} first={i === 0} />
            ) : (
              <DocRow
                key={d.id}
                doc={d}
                to={`${basePath}/${d.id}`}
                first={i === 0}
                minHeight={72}
              />
            ),
          )}
        </YearGroup>
      ))}
    </>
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

  const addClass = `${pageHeaderButton('primary', variant, { tall: true, large: true })} ${isDesktop ? '' : 'w-full'}`
  const offline = useConnectivity() === 'offline'
  const add = data?.canWrite ? (
    offline ? (
      <span className="flex flex-col items-start gap-2">
        <button
          type="button"
          aria-disabled="true"
          className={`inline-flex min-h-[52px] flex-1 cursor-not-allowed items-center justify-center rounded-2xl border-2 border-disabled-edge bg-disabled px-6 text-[17px] font-extrabold text-placeholder ${isDesktop ? '' : 'w-full'}`}
        >
          {DOCS.addPlus}
        </button>
        <span className="text-[14px] leading-[normal] text-body">{DOCS.offlineAdd}</span>
      </span>
    ) : data.planAllowsAdd ? (
      <Link to={`${scope.basePath}/nuevo`} className={addClass}>
        {DOCS.addPlus}
      </Link>
    ) : (
      <span className="flex flex-col items-start gap-1.5">
        <button
          type="button"
          onClick={() => setPlanOpen(true)}
          className={`${pageHeaderButton('secondary', variant, { tall: true, large: true })} ${isDesktop ? '' : 'w-full'}`}
        >
          {DOCS.addPlus}
        </button>
        <span className="rounded-full bg-hint px-2.5 py-0.5 text-[12px] font-extrabold text-action">
          {DOCS.planMark}
        </span>
      </span>
    )
  ) : undefined

  // Without a connection and without a copy: the standard offline screen. With data, a refresh that fails never replaces it.
  if (needsConnection(query)) return <OfflineMissing />

  const title = scope.personal ? DOCS.mineTitle : `${DOCS.title} de ${scope.name ?? ''}`.trim()
  const count =
    type === null ? countLine(docs.length) : `${countLine(shown.length)} · ${TYPE_NAMES[type]}`
  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={scope.backLabel}
      backTo={scope.backTo}
      title={title}
      subtitle={DOCS.sectionOrder}
      actions={add}
      state={showsLoadError(query) ? 'error' : query.isPending || !scope.subject ? 'loading' : undefined}
      errorWhat={DOCS.loadFailed}
      onRetry={() => void query.refetch()}
      phoneContent="gap-4"
    >
      {data && docs.length === 0 && (
        <div className="flex flex-col items-start gap-2.5 rounded-[22px] border-2 border-dashed border-hint-border px-5 py-[22px]">
          <h2 className="text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink">
            {DOCS.emptyTitle}
          </h2>
          <p className="max-w-[560px] text-[15px] leading-[1.55] text-body">
            {DOCS.emptyText(scope.name ?? 'tu hijo')}
          </p>
        </div>
      )}
      {data && docs.length > 0 && (
        <>
          {!data.canWrite && (
            <p className="rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-3 text-[14px] leading-[1.5] text-body">
              {DOCS.caregiver}
            </p>
          )}
          <DocTypeFilter docs={docs} value={type} desktop={isDesktop} onChange={setType} />
          <span
            className={`font-bold leading-[normal] text-ink ${isDesktop ? 'text-[15px]' : 'text-[14px]'}`}
          >
            {count}
          </span>
          {shown.length === 0 ? (
            <p className="text-[15px] font-bold text-ink">{DOCS.noMatches}</p>
          ) : (
            <Years docs={shown} basePath={scope.basePath} desktop={isDesktop} />
          )}
        </>
      )}
      {planOpen && (
        <FreemiumLimitModal
          reason="documents"
          onStayFree={() => setPlanOpen(false)}
          onViewPlans={() => navigate('/planes')}
        />
      )}
    </RoutinePageFrame>
  )
}
