import { Link } from 'react-router-dom'
import type { Subject } from '../../shared/subject'
import { hasAnswered } from '../../shared/offline/queryView'
import { useReportSettled } from '../../shared/ui/skeleton/useReportSettled'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { SectionTitle } from '../childDetail/ChildDetailParts'
import { EntryRow } from './EntryRow'
import { ILLNESS } from './illnessLogText'
import { useRecentIllnessLog } from './hooks'
import { illnessHref } from './useIllnessScope'
import type { IllnessEntry } from './types'

interface IllnessLogSectionProps {
  /** A child, or the person (their own profile at `/yo`, somebody's shared one). */
  subject: Subject
  /** The session can write down here (never in somebody else's shared profile). */
  canWrite: boolean
  variant: 'phone' | 'desktop'
}

/**
 * «Bitácora» in a child's detail and in a person's profile (specs/082): the three most recent annotations as compact rows,
 * «Ver toda la bitácora» and, for who can write, «Anotar» (an outline button: «Nueva consulta» stays the one solid button). Both
 * designs. If the log cannot be read (a person who stopped sharing) nothing is drawn.
 */
export function IllnessLogSection({ subject, canWrite, variant }: IllnessLogSectionProps) {
  const recent = useRecentIllnessLog(subject)
  useReportSettled(hasAnswered(recent))
  const account = useCurrentAccount().data
  const desktop = variant === 'desktop'
  const entries = recent.data?.entries ?? []
  if (recent.isError && !recent.data) return null
  const href = illnessHref(subject, account?.id)
  return (
    <section id="bitacora" aria-label={ILLNESS.title} className={`flex scroll-mt-16 flex-col ${desktop ? 'gap-3' : 'gap-2.5'}`}>
      <SectionTitle variant={variant}>{ILLNESS.title}</SectionTitle>
      <RecentEntries entries={entries} loaded={recent.isSuccess} />
      <div className={`flex ${desktop ? 'flex-row items-center gap-5' : 'flex-col gap-1'}`}>
        {canWrite && (
          <Link
            to={`${href}/nueva`}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center self-start rounded-2xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint"
          >
            {ILLNESS.add}
          </Link>
        )}
        <Link to={href} className="inline-flex min-h-11 items-center self-start text-[15px] font-extrabold text-action hover:underline">
          {ILLNESS.seeAll}
        </Link>
      </div>
    </section>
  )
}

/** The few recent entries as compact rows, or the sentence that there are none (once the log is read). */
function RecentEntries({ entries, loaded }: { entries: IllnessEntry[]; loaded: boolean }) {
  if (entries.length > 0) {
    return (
      <ul className="flex flex-col gap-2.5">
        {entries.map((entry) => (
          <EntryRow key={entry.id} entry={entry} compact />
        ))}
      </ul>
    )
  }
  if (!loaded) return null
  return <p className="rounded-[22px] bg-surface px-5 py-4 text-[15px] font-bold text-ink shadow-[0_8px_20px_rgba(4,37,43,0.07)]">{ILLNESS.empty}</p>
}
