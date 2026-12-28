import type { ReactNode } from 'react'
import type { RevealSlot } from '../../shared/ui/skeleton/RevealRegion'
import type { RevealTrack } from '../../shared/ui/skeleton/revealState'
import { ChildDetailSkeleton, type SkeletonSlot } from './ChildDetailSkeleton'

// specs/110 (contracts/revelado.md): the parts of the child's detail from top to bottom, with their column and shape. One list
// for the page and for what is drawn while the session is confirmed (`ChildDetailLoading`), so nothing changes place.

type Variant = 'phone' | 'desktop'

const PARTS = {
  // First, so that nothing shows before the account says who the child is and what the session can do.
  cuenta: { track: 'top', shape: null, optional: true },
  hoy: { track: 'top', shape: 'hoy' },
  'en-caso-de': { track: 'top', shape: 'en-caso-de', optional: true },
  unidos: { track: 'top', shape: null, optional: true },
  indice: { track: 'main', shape: 'indice' },
  consultas: { track: 'main', shape: 'consultas' },
  suplementos: { track: 'main', shape: 'suplementos' },
  actividades: { track: 'main', shape: 'actividades' },
  bitacora: { track: 'main', shape: 'bitacora' },
  documentos: { track: 'main', shape: 'documentos' },
  cartilla: { track: 'main', shape: 'cartilla' },
  crecimiento: { track: 'main', shape: 'crecimiento' },
  ficha: { track: 'main', shape: 'ficha' },
  tratamiento: { track: 'side', shape: 'lado', optional: true },
  cita: { track: 'side', shape: 'lado' },
  resumen: { track: 'side', shape: 'lado', optional: true },
  mas: { track: 'bottom', shape: 'mas' },
} satisfies Record<string, { track: RevealTrack; shape: SkeletonSlot | null; optional?: boolean }>

type PartId = keyof typeof PARTS

const SECTIONS: PartId[] = ['indice', 'consultas', 'suplementos', 'actividades', 'bitacora', 'documentos', 'cartilla', 'crecimiento', 'ficha']

const ORDER: Record<Variant, PartId[]> = {
  phone: ['cuenta', 'hoy', 'en-caso-de', 'tratamiento', 'cita', ...SECTIONS, 'mas', 'unidos'],
  desktop: ['cuenta', 'hoy', 'en-caso-de', 'unidos', ...SECTIONS, 'tratamiento', 'cita', 'resumen', 'mas'],
}

export type ChildDetailContent = Partial<Record<PartId, { content: ReactNode; settled?: boolean }>>

/**
 * On the phone «Hoy» goes from 126 px to more than 500 and everything hangs from it: until it arrives it stands alone, tall,
 * with nothing below to push (owner's decision, 2026-12-27). On the web its height is closer and the shapes stay below.
 */
const PHONE_TODAY = { holdsBelow: true, holdingSkeleton: <ChildDetailSkeleton slot="hoy-alto" variant="phone" /> }

/** The slots of the region; a part without content draws only its shape. On the phone everything is one column. */
export function childDetailSlots(variant: Variant, parts: ChildDetailContent = {}): RevealSlot[] {
  return ORDER[variant].map((id) => {
    const part: { track: RevealTrack; shape: SkeletonSlot | null; optional?: boolean } = PARTS[id]
    return {
      id,
      track: variant === 'desktop' ? part.track : 'main',
      // On the web the appointment holds the right column while it waits; on the phone it may not exist, so it draws nothing.
      optional: id === 'cita' ? variant === 'phone' : part.optional,
      skeleton: part.shape && <ChildDetailSkeleton slot={part.shape} variant={variant} />,
      content: null,
      ...(id === 'hoy' && variant === 'phone' && PHONE_TODAY),
      ...parts[id],
    }
  })
}
