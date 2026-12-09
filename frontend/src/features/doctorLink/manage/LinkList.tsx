import { useState } from 'react'
import { DL } from '../doctorLinkText'
import { useDoctorLinks } from '../hooks'
import { LinkCard } from './LinkCard'

const L = DL.list

/**
 * The family's list (specs/105, contracts/ui.md §2): the links in force with «Cortar liga», and the ones that ended in the last 90
 * days apart, folded. `justCreated` keeps «Aún no hay ligas» away while the list catches up with the link just made.
 */
export function LinkList({ childId, justCreated }: { childId: string; justCreated: boolean }) {
  const query = useDoctorLinks(childId)
  const [showPrevious, setShowPrevious] = useState(false)
  const links = query.data

  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col gap-2 text-[15px] text-body">
        <p>{DL.listFailed}</p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-11 cursor-pointer self-start rounded-2xl border-2 border-action px-4 font-extrabold text-action">
          {DL.retry}
        </button>
      </div>
    )
  }
  if (!links) return null
  if (links.active.length === 0 && links.previous.length === 0) return justCreated ? null : <p className="text-[15px] text-body">{DL.empty}</p>

  return (
    <div className="flex flex-col gap-4">
      {links.active.length > 0 && (
        <section aria-label={L.active} className="flex flex-col gap-2">
          <h2 className="text-lg font-black text-ink">{L.active}</h2>
          <p className="text-[13px] text-slate-600">{L.noEdit}</p>
          <ul className="flex flex-col gap-3">
            {links.active.map((link) => (
              <LinkCard key={link.id} childId={childId} link={link} />
            ))}
          </ul>
        </section>
      )}
      {links.previous.length > 0 && (
        <section aria-label={L.previous} className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={showPrevious}
            onClick={() => setShowPrevious((open) => !open)}
            className="min-h-11 cursor-pointer self-start text-left text-lg font-black text-ink"
          >
            {L.previous} ({links.previous.length})
          </button>
          {showPrevious && (
            <ul className="flex flex-col gap-3">
              {links.previous.map((link) => (
                <LinkCard key={link.id} childId={childId} link={link} ended={link} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
