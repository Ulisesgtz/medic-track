import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { revealState, STALL_MS, type Revealed, type RevealSlotInfo, type RevealTrack } from './revealState'
import { RevealSlotReport, useReportSettled } from './useReportSettled'

// specs/110 (contracts/revelado.md): one skeleton for a whole screen, which gives way from top to bottom. Every section is
// mounted from the start (their requests run side by side); the ones not in turn are `hidden` and their shape is drawn.

export interface RevealSlot extends RevealSlotInfo {
  skeleton: ReactNode
  /** Drawn instead of `skeleton` while the section is holding back what is below it (`holdsBelow`). */
  holdingSkeleton?: ReactNode
  content: ReactNode
  /** Only when the page already knows it answered; a section with its own query calls `useReportSettled`. */
  settled?: boolean
}

export type RevealTracks = Record<RevealTrack, ReactNode>

interface RevealRegionProps {
  /** What is announced while loading: «Cargando la ficha». */
  label: string
  /** In order, from top to bottom. The same list for the whole load. */
  slots: RevealSlot[]
  /** No clock: nothing is going to answer yet, so no optional shape may show up. */
  waitOnly?: boolean
  /** Places each column where the screen wants it. */
  children: (tracks: RevealTracks) => ReactNode
}

function PageSettled({ settled }: { settled: boolean }) {
  useReportSettled(settled)
  return null
}

function Slot({ slot, state, released, onSettled }: { slot: RevealSlot; state: Revealed; released: boolean; onSettled: (id: string) => void }) {
  const report = useCallback(() => onSettled(slot.id), [onSettled, slot.id])
  const shown = state === 'content'
  const shape = slot.holdsBelow && !released ? (slot.holdingSkeleton ?? slot.skeleton) : slot.skeleton
  return (
    <>
      {state === 'skeleton' && (
        <div data-reveal="skeleton" data-slot={slot.id} className="scroll-mt-16">
          {shape}
        </div>
      )}
      {/* The same element while it waits and once shown, so showing does not remount. `contents`: no box of its own, so an
          empty section leaves no gap and the sticky index keeps working. */}
      <div hidden={!shown} className={shown ? 'contents' : undefined} data-reveal={shown ? 'content' : undefined} data-slot={shown ? slot.id : undefined}>
        <RevealSlotReport.Provider value={report}>
          <PageSettled settled={slot.settled ?? false} />
          {slot.content}
        </RevealSlotReport.Provider>
      </div>
    </>
  )
}

/** Give it a `key` (the child) so that another screenful starts over. */
export function RevealRegion({ label, slots, waitOnly = false, children }: RevealRegionProps) {
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set())
  const [released, setReleased] = useState(false)
  const onSettled = useCallback((id: string) => setSettled((before) => (before.has(id) ? before : new Set(before).add(id))), [])
  const done = slots.every((slot) => settled.has(slot.id))

  // The clock starts again with each answer (`settled` changes) and stops when all have answered.
  useEffect(() => {
    if (done || released || waitOnly) return
    const timer = setTimeout(() => setReleased(true), STALL_MS)
    return () => clearTimeout(timer)
  }, [settled, done, released, waitOnly])

  const states = revealState(slots, settled, released)
  const track = (name: RevealTrack) =>
    slots.filter((slot) => slot.track === name).map((slot) => <Slot key={slot.id} slot={slot} state={states[slot.id]} released={released} onSettled={onSettled} />)

  return (
    <>
      {/* Outside the busy area: `aria-busy` around it could silence it (research R7). */}
      <span role="status" className="sr-only">
        {done ? '' : label}
      </span>
      <div className="contents" aria-busy={done ? undefined : true}>
        {children({ top: track('top'), main: track('main'), side: track('side'), bottom: track('bottom') })}
      </div>
    </>
  )
}
