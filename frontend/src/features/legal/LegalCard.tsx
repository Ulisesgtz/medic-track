import { Link } from 'react-router-dom'
import { formatDateWritten, localDay } from '../../shared/date'
import { cardClass } from '../account/DownloadCard'
import { LEGAL, PRIVACY_EMAIL } from './legalText'
import { LEGAL_PATHS } from './paths'

const texts = LEGAL.card
const DOCUMENTS = ['terms', 'privacy'] as const

/**
 * «Términos y privacidad» in «Mi cuenta» (specs/111, ui.md §6): when they were accepted, one tap to each document and how to
 * withdraw the consent. `acceptedAt` is an instant: the date shown is the device's local day. Without it, no date is said.
 */
export function LegalCard({ acceptedAt }: { acceptedAt?: string | null }) {
  const [before, after] = texts.withdraw.split(PRIVACY_EMAIL)
  return (
    <section className={cardClass} aria-labelledby="legal-title">
      <h2 id="legal-title" className="text-[17px] font-black text-ink">
        {texts.title}
      </h2>
      {acceptedAt && (
        <p className="text-[15px] leading-relaxed text-body">
          {texts.acceptedOn(formatDateWritten(localDay(new Date(acceptedAt))))}
        </p>
      )}
      <div className="flex flex-col">
        {DOCUMENTS.map((name) => (
          <Link
            key={name}
            to={LEGAL_PATHS[name]}
            className="flex min-h-11 items-center justify-between gap-3 text-[15px] font-bold text-action"
          >
            {LEGAL.documents[name]}
            <span aria-hidden="true">›</span>
          </Link>
        ))}
      </div>
      <p className="break-words text-[15px] leading-relaxed text-body">
        {before}
        <a href={`mailto:${PRIVACY_EMAIL}`} className="font-bold text-action underline">
          {PRIVACY_EMAIL}
        </a>
        {after}
      </p>
    </section>
  )
}
