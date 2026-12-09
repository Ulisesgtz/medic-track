import { useState } from 'react'
import { formatDayMonth, formatTime } from '../../../shared/date'
import { useConnectivity } from '../../../shared/offline/connectivity'
import { DoctorLinkError } from '../api'
import { DL } from '../doctorLinkText'
import { useRevokeDoctorLink } from '../hooks'
import type { DoctorLink, PreviousDoctorLink } from '../types'

const when = (iso: string) => `${formatDayMonth(iso)}, ${formatTime(iso)}`
const L = DL.list

const outlined =
  'min-h-11 cursor-pointer rounded-2xl border-2 border-action px-4 text-[15px] font-extrabold text-action hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

/** The words that close a link that is no longer in force: when it was cut or when it expired. */
const endedLine = (link: PreviousDoctorLink) => (link.endReason === 'revoked' ? L.cutDone(when(link.endedAt)) : L.expired(when(link.endedAt)))

/** «Cortar liga» with its confirmation: the link stops working at once and for good. Off without a connection. */
function CutControl({ childId, linkId }: { childId: string; linkId: string }) {
  const offline = useConnectivity() === 'offline'
  const revoke = useRevokeDoctorLink(childId)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cut = () =>
    revoke.mutate(linkId, {
      onError: (e) => setError(e instanceof DoctorLinkError && e.kind === 'ended' ? L.cutEnded : L.cutFailed),
    })

  if (!asking) {
    return (
      <div className="flex flex-col gap-1">
        <button type="button" disabled={offline} onClick={() => setAsking(true)} className={`${outlined} self-start`}>
          {L.cut}
        </button>
        {offline && <p className="text-[13px] text-slate-600">{DL.offline}</p>}
      </div>
    )
  }
  return (
    <div role="group" aria-label={L.cutTitle} className="flex flex-col gap-2">
      <p className="text-[15px] font-bold text-ink">{L.cutTitle}</p>
      {error && (
        <p role="alert" className="text-sm font-bold text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2.5">
        <button type="button" onClick={() => setAsking(false)} className={outlined}>
          {L.cutCancel}
        </button>
        <button type="button" disabled={offline || revoke.isPending} onClick={cut} className={outlined}>
          {L.cutConfirm}
        </button>
      </div>
    </div>
  )
}

/** One link of the family's list (specs/105, contracts/ui.md §2): its note, what it shows, when it ends and who made it. */
export function LinkCard({ childId, link, ended }: { childId: string; link: DoctorLink; ended?: PreviousDoctorLink }) {
  return (
    <li className="flex flex-col gap-1.5 rounded-[18px] border border-hint-edge bg-surface px-4 py-3.5">
      <p className="text-[15px] font-extrabold text-ink">{link.note ?? L.noNote}</p>
      <p className="text-[15px] text-body">{link.sections.map((s) => DL.sectionNames[s]).join(' · ')}</p>
      <p className="text-[14px] text-body">{ended ? endedLine(ended) : L.expires(when(link.expiresAt))}</p>
      <p className="text-[14px] text-body">{L.createdBy(link.createdBy?.firstName ?? null, formatDayMonth(link.createdAt))}</p>
      <p className="text-[14px] text-body">{link.lastOpenedAt ? L.opened(when(link.lastOpenedAt)) : L.neverOpened}</p>
      {!ended && <CutControl childId={childId} linkId={link.id} />}
    </li>
  )
}
