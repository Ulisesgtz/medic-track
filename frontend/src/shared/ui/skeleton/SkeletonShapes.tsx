import type { ReactNode } from 'react'

// specs/110 (contracts/formas.md): the pieces every skeleton is drawn with. Decoration only: `aria-hidden`, no text and no
// animation; the screen announces that it loads once (`RevealRegion`).

type Variant = 'phone' | 'desktop'

const card = 'rounded-[22px] border-[1.5px] border-hint-edge bg-surface'

export function Bar({ className }: { className: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-skel ${className}`} />
}

/** A section's title: a 44 px line, with a bar as wide as the drawing's. */
export function SkeletonTitle({ width = 90 }: { width?: number }) {
  return (
    <div aria-hidden="true" className="flex h-11 items-center">
      <span className="block h-[18px] rounded-md bg-skel" style={{ width }} />
    </div>
  )
}

/** A row: a 36 px square and two bars; 68 px on the phone, 64 px on the web. */
export function SkeletonRow({ variant }: { variant: Variant }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-3 px-4 ${variant === 'desktop' ? 'h-16' : 'h-[68px]'}`}>
      <span className="h-9 w-9 shrink-0 rounded-[10px] bg-skel" />
      <span className="flex flex-1 flex-col gap-2">
        <Bar className="h-3 w-3/5" />
        <Bar className="h-2.5 w-2/5" />
      </span>
    </div>
  )
}

export function SkeletonRows({ variant, count }: { variant: Variant; count: number }) {
  return (
    <div aria-hidden="true" className={`${card} divide-y divide-hint-edge`}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRow key={i} variant={variant} />
      ))}
    </div>
  )
}

/** A card with a fixed height; `children` are the blocks inside it. */
export function SkeletonCard({ height, children }: { height: number | string; children?: ReactNode }) {
  return (
    <div aria-hidden="true" className={`${card} flex flex-col gap-3.5 overflow-hidden p-[18px]`} style={{ height }}>
      {children ?? <Bar className="h-[18px] w-20" />}
    </div>
  )
}

/** The place of a button; `className` gives its size. */
export function SkeletonButton({ className }: { className: string }) {
  return <span aria-hidden="true" className={`block rounded-[14px] bg-skel ${className}`} />
}
