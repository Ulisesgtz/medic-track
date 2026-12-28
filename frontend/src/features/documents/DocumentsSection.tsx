import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import type { Subject } from '../../shared/subject'
import { hasAnswered } from '../../shared/offline/queryView'
import { useReportSettled } from '../../shared/ui/skeleton/useReportSettled'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { Chevron, PlusIcon } from './DocTypeIcon'
import { DocRow, rowsCard } from './DocRows'
import { DOCS } from './documentText'
import { useDocuments } from './hooks'
import type { DocumentSummary } from './types'

const RECENT = 3

interface DocumentsSectionProps {
  /** A child's documents (the child's detail)… */
  childId?: string
  /** …or a person's: their own at `/yo` or somebody's who shares with the session. */
  subject?: Subject
  /** The privacy sentence of the person's own documents (state I). */
  note?: string
  /** Kept for the callers: the mock draws the same section in both designs. */
  variant?: 'phone' | 'desktop'
}

/** The address of a subject's documents: `/children/:id/documentos`, `/yo/documentos` or `/personas/:accountId/documentos`. */
function documentsBase(subject: Subject, myAccountId: string | undefined): string {
  if (subject.kind === 'child') return `/children/${subject.childId}/documentos`
  return subject.accountId === myAccountId
    ? '/yo/documentos'
    : `/personas/${subject.accountId}/documentos`
}

const addButton =
  'inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-hint-border bg-transparent text-[15px] font-extrabold text-action hover:bg-hint'
const planMark =
  'flex-none rounded-full border-[1.5px] border-hint-border bg-hint px-2.5 py-[3px] text-[12px] font-extrabold tracking-[0.06em] text-action uppercase'

const wrapNote =
  'rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-3 text-[14px] leading-[1.5] text-body'

function Heading({ count, marked }: { count: number; marked: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="text-[20px] leading-[normal] font-black tracking-[-0.02em] text-ink">
        {DOCS.title}
      </h2>
      {count > 0 && (
        <span className="text-[14px] leading-[normal] font-bold text-muted">
          {DOCS.totalLine(count)}
        </span>
      )}
      {marked && <span className={planMark}>{DOCS.planMark}</span>}
    </div>
  )
}

function EmptyBox({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-[22px] border-2 border-dashed border-hint-border px-5 py-[22px]">
      <h3 className="text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink">
        {DOCS.emptyTitle}
      </h3>
      <p className="max-w-[560px] text-[15px] leading-[1.55] text-body">{DOCS.emptyText(name)}</p>
    </div>
  )
}

function RecentCard({ docs, base }: { docs: DocumentSummary[]; base: string }) {
  return (
    <div className={rowsCard}>
      {docs.slice(0, RECENT).map((d, i) => (
        <DocRow key={d.id} doc={d} to={`${base}/${d.id}`} first={i === 0} minHeight={68} />
      ))}
      <Link
        to={base}
        className="flex min-h-[52px] items-center justify-between border-t border-hint-edge px-4 text-[15px] font-extrabold text-action hover:bg-hint"
      >
        <span>{DOCS.seeAll(docs.length)}</span>
        <Chevron />
      </Link>
    </div>
  )
}

function AddButton({
  base,
  marked,
  allowed,
  onBlocked,
}: {
  base: string
  marked: boolean
  allowed: boolean
  onBlocked: () => void
}) {
  const inside = (
    <>
      <PlusIcon />
      {DOCS.add}
      {marked && <span className={planMark}>{DOCS.planMark}</span>}
    </>
  )
  return allowed ? (
    <Link to={`${base}/nuevo`} className={addButton}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onBlocked} className={addButton}>
      {inside}
    </button>
  )
}

/**
 * «Documentos» in a child's detail (specs/103, states A, A2, F and I), as the mock draws it in both designs: the title with «N en
 * total», the three most recent in one card with «Ver todos (N)» at its foot and, for who can write, «Agregar documento» as a dashed
 * button («Nueva consulta» stays the one solid button). With none it says what to keep here. When the plan does not allow adding, the
 * section carries the «Plan completo» mark and the button opens the plan notice. If the list cannot be read nothing is drawn.
 */
export function DocumentsSection({ childId, subject, note }: DocumentsSectionProps) {
  const account = useCurrentAccount().data
  const whose: Subject = subject ?? { kind: 'child', childId: childId ?? '' }
  const query = useDocuments(whose)
  useReportSettled(hasAnswered(query))
  const navigate = useNavigate()
  const [planOpen, setPlanOpen] = useState(false)
  const data = query.data
  const base = documentsBase(whose, account?.id)
  const docs = data?.documents ?? []
  const childName =
    whose.kind === 'child'
      ? account?.children.find((c) => c.id === whose.childId)?.firstName
      : undefined
  const marked = !!data?.canWrite && !data.planAllowsAdd
  return (
    <section id="documentos" aria-label={DOCS.title} className="flex scroll-mt-16 flex-col gap-4">
      <Heading count={docs.length} marked={marked} />
      {note && <p className={wrapNote}>{note}</p>}
      {query.isError && !data && <p className={wrapNote}>{DOCS.sectionFailed}</p>}
      {data && docs.length === 0 && <EmptyBox name={childName ?? 'tu familia'} />}
      {docs.length > 0 && <RecentCard docs={docs} base={base} />}
      {data?.canWrite && (
        <AddButton
          base={base}
          marked={marked}
          allowed={data.planAllowsAdd}
          onBlocked={() => setPlanOpen(true)}
        />
      )}
      {planOpen && (
        <FreemiumLimitModal
          reason="documents"
          onStayFree={() => setPlanOpen(false)}
          onViewPlans={() => navigate('/planes')}
        />
      )}
    </section>
  )
}
