import { useState } from 'react'
import { useConnectivity } from '../../shared/offline/connectivity'
import { ExternalLink } from '../../shared/links/ExternalLink'
import { parseLink } from '../../shared/links/safeLink'
import { DOCS } from './documentText'
import { LinkTile } from './FileTile'
import type { DocumentLink } from './types'

interface LinkRowProps {
  link: DocumentLink
}

/** The outlined 44 px button of the detail («Abrir», «Abrir liga ↗»): the mock's, radius 14. */
export const openButton =
  'inline-flex min-h-11 flex-none cursor-pointer items-center justify-center rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:opacity-60'

/**
 * One saved link in a document's detail (specs/103 US2), as the mock draws it: the chain, the name, «Se abre en: dominio» and
 * «Abrir liga ↗». The tap goes through `ExternalLink` (a new tab with `noopener noreferrer` and no referrer); a link that no longer
 * passes the check — or an empty one kept offline — is plain text, never an `<a>`.
 */
export function LinkRow({ link }: LinkRowProps) {
  const ok = parseLink(link.url).ok
  // Offline the address is never kept on the phone (D10): the button is still there and says why it cannot open.
  // Without a connection a link never opens either (a live anchor would try to open a tab that cannot load).
  const offline = useConnectivity() === 'offline'
  const kept = link.url === '' || offline
  const [note, setNote] = useState(false)
  const title = link.name?.trim() || link.host
  const [lead, host] = DOCS.domain(link.host).split(link.host)
  return (
    <li className="flex min-h-[60px] flex-wrap items-center gap-x-3 gap-y-2.5">
      <LinkTile />
      <span className="flex min-w-0 flex-[1_1_150px] flex-col gap-px">
        <span className="text-[16px] leading-[normal] font-extrabold text-ink">{title}</span>
        <span className="text-[14px] leading-[normal] text-body">
          {lead}
          <strong className="font-bold text-ink">{link.host}</strong>
          {host}
        </span>
      </span>
      {ok && !kept && (
        <ExternalLink href={link.url} className={openButton}>
          {DOCS.openLink}
        </ExternalLink>
      )}
      {kept && (
        <button type="button" onClick={() => setNote(true)} className={openButton}>
          {DOCS.openLink}
        </button>
      )}
      {kept && note && (
        <span
          role="status"
          className="basis-full self-start rounded-xl border-[1.5px] border-hint-border bg-hint px-3 py-2 text-[14px] leading-[normal] font-bold text-ink"
        >
          {DOCS.offlineLink}
        </span>
      )}
    </li>
  )
}
