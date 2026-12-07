import type { DocumentType } from './types'

const PATHS: Record<DocumentType, string[]> = {
  lab_test: ['M9 3h6', 'M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3'],
  imaging: ['M4 5h16v14H4z', 'M8 9h8', 'M8 13h8', 'M8 16h4'],
  insurance: ['M12 3l8 3v6c0 4-3 7-8 9-5-2-8-5-8-9V6z'],
  certificate: ['M6 3h9l4 4v14H6z', 'M15 3v4h4', 'M9 13h7', 'M9 17h5'],
  medical_summary: ['M7 3h10v18H7z', 'M10 8h4', 'M10 12h4', 'M10 16h3'],
  other: ['M5 4h14v16H5z', 'M9 9h6', 'M9 13h6'],
}

/** A line icon for a document type: decorative (the type's name is always written next to it). */
export function DocTypeIcon({ type, className = 'size-5' }: { type: DocumentType; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {PATHS[type].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
