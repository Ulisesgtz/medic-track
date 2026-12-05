import { telHref } from '../../shared/phone'
import { DOCTORS } from './doctorsText'

// specs/099: small pieces shared by the directory's screens, drawn as the delivered design.

/** The phone of the design (18 px, line). */
export function PhoneIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
    </svg>
  )
}

/** The map pin of the design (18 px, line). */
export function MapPinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  )
}

/** The «opens outside» arrow of a link that leaves the app (15 px). */
export function ExternalIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  )
}

/** «Llamar» beside a phone: a `tel:` link (44 px target, outlined). Null when the number can't be dialed. */
export function CallLink({ number, name, className = '' }: { number: string; name: string; className?: string }) {
  const href = telHref(number)
  if (!href) return null
  return (
    <a
      href={href}
      aria-label={`${DOCTORS.call} a ${name}`}
      className={`inline-flex min-h-11 w-[103px] flex-none cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-action text-[15px] font-extrabold text-action hover:bg-hint ${className}`}
    >
      <PhoneIcon />
      {DOCTORS.call}
    </a>
  )
}

/** «Puedes ver y llamar a los doctores…» for who can only see. */
export function CaregiverNote({ desktop }: { desktop: boolean }) {
  return (
    <p role="note" className={`rounded-[14px] border border-hint-border bg-hint leading-normal text-body ${desktop ? 'px-[18px] py-3.5 text-[14px]' : 'px-4 py-3.5 text-[14px]'}`}>
      {DOCTORS.caregiverNote}
    </p>
  )
}
