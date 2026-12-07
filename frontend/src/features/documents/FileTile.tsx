import type { FileKind } from './types'

/** The square of a file in a list: «PDF» in letters or a photo mark on the tile's gradient. Decorative; its line says what it is. */
export function FileTile({ kind }: { kind: FileKind }) {
  return (
    <span aria-hidden="true" className="flex size-[52px] flex-none items-center justify-center rounded-xl bg-linear-to-br from-doc-tile-from to-doc-tile-to text-ink">
      {kind === 'pdf' ? (
        <span className="text-[13px] font-extrabold tracking-wide">PDF</span>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-6">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M4 18l5-5 4 4 3-3 4 4" />
        </svg>
      )}
    </span>
  )
}
