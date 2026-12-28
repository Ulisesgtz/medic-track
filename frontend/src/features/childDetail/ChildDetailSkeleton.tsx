import { Bar, SkeletonButton, SkeletonCard, SkeletonRows, SkeletonTitle } from '../../shared/ui/skeleton/SkeletonShapes'

// specs/110 (contracts/formas.md, drawings approved on 2026-12-27): the shape of each part of the child's detail while it
// loads, with the gaps of the real screen. Decoration only: the region announces that it loads.

type Variant = 'phone' | 'desktop'

/** The sections of the page: the title's width, the rows, and what hangs below the card. */
const SECTIONS = {
  'en-caso-de': { title: 120, rows: 1 },
  consultas: { title: 90, rows: 2 },
  suplementos: { title: 120, rows: 1, after: 'button' },
  actividades: { title: 110, rows: 2 },
  bitacora: { title: 80, rows: 1, after: 'small' },
  documentos: { title: 120, rows: 3, after: 'wide' },
  cartilla: { title: 180, rows: 1, after: 'note' },
  crecimiento: { title: 110, rows: 1 },
} as const

export type SkeletonSlot = keyof typeof SECTIONS | 'hoy' | 'hoy-alto' | 'lado' | 'indice' | 'ficha' | 'mas'

const BUTTONS = {
  button: { phone: 'h-12 w-full', desktop: 'h-12 w-[190px]' },
  small: { phone: 'h-11 w-[90px]', desktop: 'h-11 w-[90px]' },
  wide: { phone: 'h-14 w-full', desktop: 'h-14 w-full' },
}

/** The widths of the index's pills, as drawn. */
const PILLS = { phone: [98, 124, 112, 85, 118], desktop: [96, 119, 108, 85, 119, 84, 108, 69] }

const gap = (variant: Variant) => (variant === 'desktop' ? 'gap-3' : 'gap-2.5')

function Section({ slot, variant }: { slot: keyof typeof SECTIONS; variant: Variant }) {
  const shape: { title: number; rows: number; after?: keyof typeof BUTTONS | 'note' } = SECTIONS[slot]
  return (
    <div aria-hidden="true" className={`flex flex-col ${slot === 'documentos' ? 'gap-4' : gap(variant)}`}>
      <SkeletonTitle width={shape.title} />
      <SkeletonRows variant={variant} count={shape.rows} />
      {shape.after === 'note' && <Bar className="h-3 w-[315px] max-w-full" />}
      {shape.after && shape.after !== 'note' && <SkeletonButton className={BUTTONS[shape.after][variant]} />}
    </div>
  )
}

/**
 * How many rows the tall «Hoy» draws: 24 of 60 px are 1440 px, more than the tallest screen with the phone design (below
 * 900 px wide, a tablet upright). What does not fit is cut off.
 */
const TALL_ROWS = 24

/** A row like a dose of «Hoy»: the icon, two lines and the button at the right. */
function DoseShape() {
  return (
    <span className="flex h-[60px] shrink-0 items-center gap-3 border-b border-hint-edge">
      <span className="h-9 w-9 shrink-0 rounded-[10px] bg-skel" />
      <span className="flex flex-1 flex-col gap-2">
        <Bar className="h-3.5 w-[96px]" />
        <Bar className="h-3 w-[60px]" />
      </span>
      <SkeletonButton className="h-11 w-24 shrink-0" />
    </span>
  )
}

/**
 * The phone's «Hoy» while it stands alone: a card as tall as the screen (`100dvh`, so it reaches past the bottom edge whatever
 * the header measures) with rows all the way down.
 */
function TallToday() {
  return (
    <SkeletonCard height="100dvh">
      <Bar className="h-5 w-[60px] shrink-0" />
      <span className="flex flex-col">
        {Array.from({ length: TALL_ROWS }, (_, i) => (
          <DoseShape key={i} />
        ))}
      </span>
    </SkeletonCard>
  )
}

/** «Hoy»: two blocks on the phone; three columns and one block on the web. */
function Today({ variant }: { variant: Variant }) {
  return (
    <SkeletonCard height={variant === 'desktop' ? 230 : 240}>
      <Bar className="h-5 w-[60px] shrink-0" />
      {variant === 'desktop' ? (
        <>
          <span className="grid grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="flex flex-col gap-2">
                <Bar className="h-3 w-[70px]" />
                <Bar className="h-14 w-full rounded-xl" />
              </span>
            ))}
          </span>
          <Bar className="h-11 w-full shrink-0 rounded-xl" />
        </>
      ) : (
        <>
          <Bar className="h-14 w-full shrink-0 rounded-xl" />
          <Bar className="h-14 w-full shrink-0 rounded-xl" />
        </>
      )}
    </SkeletonCard>
  )
}

/** The one card of the web's right column (also the place of a card that shows up late on the phone). */
function Side() {
  return (
    <SkeletonCard height={100}>
      <Bar className="h-3 w-20 shrink-0" />
      <Bar className="h-3.5 w-[206px] max-w-full shrink-0" />
      <Bar className="h-3 w-[142px] shrink-0" />
    </SkeletonCard>
  )
}

/** The index's pills: one row on the phone (as tall as the sticky bar), wrapped on the web. */
function Index({ variant }: { variant: Variant }) {
  return (
    <div aria-hidden="true" className={`flex gap-2 ${variant === 'desktop' ? 'flex-wrap' : '-mx-5 overflow-hidden border-b border-transparent px-5 py-2'}`}>
      {PILLS[variant].map((width, i) => (
        <span key={i} className="h-11 shrink-0 rounded-full bg-skel" style={{ width }} />
      ))}
    </div>
  )
}

function Record() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2.5">
      <SkeletonTitle width={60} />
      <SkeletonCard height={180}>
        <Bar className="h-4 w-[40%] shrink-0" />
        <Bar className="h-[13px] w-[85%] shrink-0" />
        <Bar className="h-[13px] w-[70%] shrink-0" />
        <SkeletonButton className="h-11 w-[150px] shrink-0" />
      </SkeletonCard>
    </div>
  )
}

/** «Lo demás»: four rows of 52 px on the phone, a strip of 64 px on the web. */
function More({ variant }: { variant: Variant }) {
  if (variant === 'desktop')
    return (
      <div aria-hidden="true" className="grid h-16 grid-cols-4 items-center gap-6 border-y border-hint-edge px-4">
        {[0, 1, 2, 3].map((i) => (
          <Bar key={i} className="h-3.5 w-3/4" />
        ))}
      </div>
    )
  return (
    <div aria-hidden="true" className="mt-2 flex flex-col border-t border-hint-edge">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="flex h-[52px] items-center border-b border-hint-edge">
          <Bar className="h-3.5 w-[140px]" />
        </span>
      ))}
    </div>
  )
}

export function ChildDetailSkeleton({ slot, variant }: { slot: SkeletonSlot; variant: Variant }) {
  switch (slot) {
    case 'hoy':
      return <Today variant={variant} />
    case 'hoy-alto':
      return <TallToday />
    case 'lado':
      return <Side />
    case 'indice':
      return <Index variant={variant} />
    case 'ficha':
      return <Record />
    case 'mas':
      return <More variant={variant} />
    default:
      return <Section slot={slot} variant={variant} />
  }
}
