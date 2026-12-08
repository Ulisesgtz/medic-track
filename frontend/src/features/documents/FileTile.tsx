import { DocTypeIcon } from './DocTypeIcon'
import type { FileKind } from './types'

/** The 52 px square of a file (the mock): a photo mark on the tile's gradient, or a sheet with «PDF» under it. Decorative; its line says what it is. */
export function FileTile({ kind, small = false }: { kind: FileKind; small?: boolean }) {
  const size = small ? 'size-11' : 'size-[52px]'
  if (kind === 'pdf')
    return (
      <span
        aria-hidden="true"
        className={`flex ${size} flex-none flex-col items-center justify-center gap-px rounded-[10px] border-[1.5px] border-hint-border bg-hint text-action`}
      >
        <DocTypeIcon type="other" className="size-5" />
        <span className="text-[12px] leading-none font-black">PDF</span>
      </span>
    )
  return (
    <span
      aria-hidden="true"
      className={`flex ${size} flex-none items-center justify-center rounded-[10px] border-[1.5px] border-hint-border bg-linear-[135deg] from-doc-tile-from to-doc-tile-to text-muted`}
    >
      <DocTypeIcon type="imaging" />
    </span>
  )
}

/** The 52 px square of a link: the chain on the surface. */
export function LinkTile({ small = false }: { small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex ${small ? 'size-11' : 'size-[52px]'} flex-none items-center justify-center rounded-[10px] border-[1.5px] border-hint-border bg-surface text-action`}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        className="size-[22px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      </svg>
    </span>
  )
}
