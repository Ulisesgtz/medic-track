import type { AccountLegal } from '../home/types'
import { LEGAL } from './legalText'

const texts = LEGAL.request

const documentName = (document: AccountLegal['changes'][number]['document']) =>
  document === 'consent' ? texts.consentChange : LEGAL.documents[document]

/** «Qué cambió»: every change since what was accepted; only an account that had accepted has one, and only with something to tell. */
export function RequestChanges({ legal }: { legal: AccountLegal }) {
  if (legal.status !== 'outdated' || legal.changes.length === 0) return null
  return (
    <section className="flex flex-col gap-1.5">
      <h2 id="request-changes" className="text-[17px] font-black text-ink">
        {texts.changesTitle}
      </h2>
      <ul aria-labelledby="request-changes" className="flex list-disc flex-col gap-1 pl-5">
        {legal.changes.map((change) => (
          <li key={`${change.document}-${change.version}`} className="text-[15px] leading-relaxed text-body [overflow-wrap:anywhere]">
            <strong className="text-ink">{documentName(change.document)}:</strong> {change.summary}
          </li>
        ))}
      </ul>
    </section>
  )
}
