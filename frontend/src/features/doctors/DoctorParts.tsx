import { Link } from 'react-router-dom'
import { telHref } from '../../shared/phone'
import { DOCTORS } from './doctorsText'

// specs/099: small pieces shared by the directory's screens, drawn as the delivered design.

const ICONS = {
  // The phone of the design (18 px).
  phone: { size: 18, stroke: 2, shape: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /> },
  // The map pin (18 px).
  pin: {
    size: 18,
    stroke: 2,
    shape: (
      <>
        <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
        <circle cx="12" cy="10" r="2.3" />
      </>
    ),
  },
  // The chevron of a row that opens (18 px).
  chevron: { size: 18, stroke: 2, shape: <path d="M9 6l6 6-6 6" /> },
  // The «opens outside» arrow of a link that leaves the app (15 px).
  external: { size: 15, stroke: 2.2, shape: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /> },
}

/** An icon of the directory: the 24-grid line drawing every one shares (round caps, the color of the text). */
export function DoctorIcon({ name }: { name: keyof typeof ICONS }) {
  const { size, stroke, shape } = ICONS[name]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
      {shape}
    </svg>
  )
}

/** «Llamar» beside a phone: a `tel:` link (44 px target, outlined). Null when the number can't be dialed. */
/**
 * The directory's screens draw their text with the line height the design has (`normal`, not the app's 1.5): the wrapper takes no
 * box of its own (`contents`), so the page's gaps stay the frame's, and what is inside inherits it.
 */
export function Plain({ children }: { children: React.ReactNode }) {
  return <div className="contents leading-[normal]">{children}</div>
}

export function CallLink({ number, name, className = '' }: { number: string; name: string; className?: string }) {
  const href = telHref(number)
  if (!href) return null
  return (
    <a
      href={href}
      aria-label={`${DOCTORS.call} a ${name}`}
      className={`inline-flex min-h-11 w-[103px] flex-none cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-action text-[15px] font-extrabold text-action hover:bg-hint ${className}`}
    >
      <DoctorIcon name="phone" />
      {DOCTORS.call}
    </a>
  )
}

/** A neutral sentence in a dashed box with the way back to the list (a doctor that is not there, nothing to add). */
export function BackToListNotice({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-start gap-3.5 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
      <p className="text-[16px] leading-normal text-body">{text}</p>
      <Link to="/doctores" className="inline-flex min-h-11 items-center text-[15px] font-extrabold text-action underline">
        {DOCTORS.backToList}
      </Link>
    </div>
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
