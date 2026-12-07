import { ExternalLink } from '../../shared/links/ExternalLink'
import { parseLink } from '../../shared/links/safeLink'
import { DOCS } from './documentText'
import type { DocumentLink } from './types'

interface LinkRowProps {
  link: DocumentLink
}

/**
 * One saved link in a document's detail (specs/103 US2). The tap goes through `ExternalLink` (a new tab with `noopener noreferrer`
 * and no referrer); a link that no longer passes the check — or an empty one kept offline — is plain text, never an `<a>`.
 */
export function LinkRow({ link }: LinkRowProps) {
  const ok = parseLink(link.url).ok
  const title = link.name?.trim() || link.host
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-bold text-ink">{title}</span>
        <span className="text-[13px] text-body">{DOCS.domain(link.host)}</span>
      </span>
      {ok && (
        <ExternalLink href={link.url} className="inline-flex min-h-11 items-center px-2 text-[14px] font-extrabold text-action hover:underline">
          {DOCS.openLink}
        </ExternalLink>
      )}
    </li>
  )
}
