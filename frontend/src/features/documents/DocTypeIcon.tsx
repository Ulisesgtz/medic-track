import type { ReactNode } from 'react'
import type { DocumentType } from './types'

// The line icons of the mock (Claude Design, spec 103): one per type, drawn on a 24 px grid with a 2 px stroke.
const ICONS: Record<DocumentType, ReactNode> = {
  lab_test: (
    <>
      <path d="M9 3.5h6M10 3.5v5.8l-4.6 8.2a2 2 0 0 0 1.7 3h9.8a2 2 0 0 0 1.7-3L14 9.3V3.5" />
      <path d="M7.8 14.5h8.4" />
    </>
  ),
  imaging: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 17l5-4 4 3 3-2.5 4 3.5" />
    </>
  ),
  insurance: (
    <>
      <path d="M12 3l7 3v5.5c0 4.3-3 7.7-7 9.5-4-1.8-7-5.2-7-9.5V6z" />
      <path d="M9.5 11h5M9.5 14h3" />
    </>
  ),
  certificate: (
    <>
      <rect x="4.5" y="4" width="15" height="11" rx="2" />
      <path d="M8 8h8M8 11h5M9 20l3-3 3 3v-5" />
    </>
  ),
  medical_summary: (
    <>
      <rect x="5" y="4.5" width="14" height="16" rx="2.5" />
      <path d="M9 4.5h6V7H9zM8.5 11h7M8.5 14.5h7" />
    </>
  ),
  other: (
    <>
      <path d="M6 3.5h8l4 4V20.5H6z" />
      <path d="M14 3.5v4h4" />
    </>
  ),
}

/** A line icon for a document type: decorative (the type's name is always written next to it). */
export function DocTypeIcon({
  type,
  className = 'size-[22px]',
}: {
  type: DocumentType
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`flex-none ${className}`}
    >
      {ICONS[type]}
    </svg>
  )
}

/** The chevron «›» that closes a row (the mock's, 18 px, in the action color). */
export function Chevron() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none text-action"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

/** The «+» of the dashed add button (the mock's, 18 px). */
export function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

/** The camera of «Agregar foto» (the mock's, 18 px). */
export function CameraIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
    >
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.2-2h5.6L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  )
}
