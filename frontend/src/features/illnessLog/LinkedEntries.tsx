import { Link } from 'react-router-dom'
import type { Subject } from '../../shared/subject'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { EntryRow } from './EntryRow'
import { ILLNESS } from './illnessLogText'
import { useIllnessLog } from './hooks'
import { illnessHref } from './useIllnessScope'

/**
 * «Anotado en la bitácora» in a consultation's detail (specs/082): the entries the family linked to it. Nothing at all — not even a
 * title — while there is none, so a consultation that was never linked looks as before. The rows are read-only here; the link goes
 * to the log of the consultation's own subject.
 */
export function LinkedEntries({ consultationId, subject }: { consultationId: string; subject: Subject }) {
  const log = useIllnessLog(subject, consultationId)
  const account = useCurrentAccount().data
  const entries = log.data?.pages.flatMap((p) => p.entries ?? []) ?? []
  if (!log.isSuccess || entries.length === 0) return null
  const logHref = illnessHref(subject, account?.id)
  return (
    <section aria-label={ILLNESS.sectionLinked} className="flex min-w-0 flex-col gap-2.5">
      <h2 className="text-[13px] font-extrabold tracking-[0.1em] text-action uppercase">{ILLNESS.sectionLinked}</h2>
      <ul className="flex flex-col gap-2.5">
        {entries.map((entry) => (
          <EntryRow key={entry.id} entry={entry} compact />
        ))}
      </ul>
      {logHref && (
        <Link to={logHref} className="inline-flex min-h-11 items-center self-start text-[15px] font-extrabold text-action hover:underline">
          {ILLNESS.seeAll}
        </Link>
      )}
    </section>
  )
}
