import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import type { Subject } from '../../shared/subject'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { SectionTitle } from '../childDetail/ChildDetailParts'
import { DocTypeIcon } from './DocTypeIcon'
import { DOCS, typeDateLine } from './documentText'
import { useDocuments } from './hooks'

const RECENT = 3

interface DocumentsSectionProps {
  /** A child's documents (the child's detail)… */
  childId?: string
  /** …or a person's: their own at `/yo` or somebody's who shares with the session. */
  subject?: Subject
  /** The privacy sentence of the person's own documents (state I). */
  note?: string
  variant: 'phone' | 'desktop'
}

/** The address of a subject's documents: `/children/:id/documentos`, `/yo/documentos` or `/personas/:accountId/documentos`. */
function documentsBase(subject: Subject, myAccountId: string | undefined): string {
  if (subject.kind === 'child') return `/children/${subject.childId}/documentos`
  return subject.accountId === myAccountId ? '/yo/documentos' : `/personas/${subject.accountId}/documentos`
}

const outline =
  'inline-flex min-h-11 cursor-pointer items-center justify-center self-start rounded-2xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint'

/**
 * «Documentos» in a child's detail (specs/103, states A and A2): the three most recent, «Ver todos (N)» and, for who can write,
 * «Agregar documento» as an outline button («Nueva consulta» stays the one solid button). With none it says what to keep here. When the
 * plan does not allow adding, the button opens the plan notice. If the list cannot be read nothing is drawn.
 */
export function DocumentsSection({ childId, subject, note, variant }: DocumentsSectionProps) {
  const mine = useCurrentAccount().data?.id
  const whose: Subject = subject ?? { kind: 'child', childId: childId ?? '' }
  const query = useDocuments(whose)
  const navigate = useNavigate()
  const [planOpen, setPlanOpen] = useState(false)
  const desktop = variant === 'desktop'
  const data = query.data
  if (query.isError && !data) return null
  const base = documentsBase(whose, mine)
  const docs = data?.documents ?? []
  return (
    <section id="documentos" aria-label={DOCS.title} className={`flex scroll-mt-16 flex-col ${desktop ? 'gap-3' : 'gap-2.5'}`}>
      <SectionTitle variant={variant}>{DOCS.title}</SectionTitle>
      {note && <p className="text-[13px] leading-normal text-body">{note}</p>}
      {data && docs.length === 0 && (
        <p className="rounded-[22px] bg-surface px-5 py-4 text-[15px] font-bold text-ink shadow-[0_8px_20px_rgba(4,37,43,0.07)]">{DOCS.emptyTitle}</p>
      )}
      {docs.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {docs.slice(0, RECENT).map((d) => (
            <li key={d.id}>
              <Link to={`${base}/${d.id}`} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)] hover:bg-hint">
                <span aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-xl bg-hint text-action">
                  <DocTypeIcon type={d.type} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-extrabold text-ink">{d.title}</span>
                  <span className="text-[13px] text-body">{typeDateLine(d.type, d.studyDate)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className={`flex ${desktop ? 'flex-row items-center gap-5' : 'flex-col gap-1'}`}>
        {data?.canWrite &&
          (data.planAllowsAdd ? (
            <Link to={`${base}/nuevo`} className={outline}>
              {DOCS.add}
            </Link>
          ) : (
            <button type="button" onClick={() => setPlanOpen(true)} className={outline}>
              {DOCS.add}
            </button>
          ))}
        {docs.length > 0 && (
          <Link to={base} className="inline-flex min-h-11 items-center self-start text-[15px] font-extrabold text-action hover:underline">
            {DOCS.seeAll(docs.length)}
          </Link>
        )}
      </div>
      {planOpen && <FreemiumLimitModal reason="documents" onStayFree={() => setPlanOpen(false)} onViewPlans={() => navigate('/planes')} />}
    </section>
  )
}
