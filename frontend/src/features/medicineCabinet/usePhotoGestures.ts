import { useCallback, useRef, useState, type PointerEvent } from 'react'
import type { Point, ScreenView } from './boxReader/geometry'
import type { Box, DetectedWord, Size } from './boxReader/types'
import { FIT, MIN_ZONE, panBy, pinch, reveal, viewOf, wordAt, zoneFrom, zoomCentered, type Camera } from './photoView'

// specs/113 research R5, with Pointer Events (finger and mouse): a tap picks a word, a drag marks a zone, two fingers zoom and move;
// with «Mover la foto» a drag moves.

const ZOOM_STEP = 1.5

interface Input {
  photo: (Size & { url: string }) | null
  words: DetectedWord[]
  moving: boolean
  onWord: (id: number) => void
  onZone: (box: Box) => void
}

/** `done`: nothing more comes of these fingers (they pinched, or were cancelled). */
type Mode = 'pending' | 'draw' | 'move' | 'pinch' | 'done'

interface Gesture {
  pointers: Map<number, Point>
  start: Point
  mode: Mode
}

const NO_STAGE: Size = { width: 0, height: 0 }
const NO_PHOTO: Size = { width: 1, height: 1 }

function pointOf(event: PointerEvent<HTMLElement>): Point {
  const stage = event.currentTarget.getBoundingClientRect()
  return { x: event.clientX - stage.left, y: event.clientY - stage.top }
}

/** The stage's size, followed while it is mounted. */
function useStageSize() {
  const [size, setSize] = useState(NO_STAGE)
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return
    const measure = () => {
      const { width, height } = node.getBoundingClientRect()
      setSize({ width, height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [size, ref] as const
}

/** The camera over the photo, whole again when the photo changes. */
function useCamera(url: string | undefined) {
  const [state, setState] = useState({ url, camera: FIT })
  const camera = state.url === url ? state.camera : FIT
  const change = useCallback((next: (camera: Camera) => Camera) => setState((s) => ({ url, camera: next(s.url === url ? s.camera : FIT) })), [url])
  return [camera, change] as const
}

/** What the fingers act on, as it is in this render. */
interface Surface {
  size: Size
  stage: Size
  view: ScreenView
  words: DetectedWord[]
  moving: boolean
  change: (next: (camera: Camera) => Camera) => void
  setDraft: (box: Box | null) => void
  onWord: (id: number) => void
  onZone: (box: Box) => void
}

const farFrom = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) > MIN_ZONE

function press(g: Gesture, event: PointerEvent<HTMLElement>, { setDraft }: Surface) {
  if (event.button > 0) return
  const point = pointOf(event)
  g.pointers.set(event.pointerId, point)
  // The moves keep coming when the finger leaves the photo.
  event.currentTarget.setPointerCapture?.(event.pointerId)
  g.mode = g.pointers.size === 1 ? 'pending' : 'pinch'
  g.start = point
  setDraft(null)
}

const firstTwo = (g: Gesture) => [...g.pointers.values()].slice(0, 2) as [Point, Point]

function pinchWith(g: Gesture, id: number, point: Point, { size, stage, change }: Surface) {
  const before = firstTwo(g)
  g.pointers.set(id, point)
  const after = firstTwo(g)
  if (after.length === 2) change((c) => pinch(size, stage, c, before, after))
}

function dragTo(g: Gesture, previous: Point, point: Point, { size, stage, view, moving, change, setDraft }: Surface) {
  if (g.mode === 'pending') {
    if (!farFrom(point, g.start)) return
    g.mode = moving ? 'move' : 'draw'
    previous = g.start
  }
  if (g.mode === 'move') change((c) => panBy(size, stage, c, point.x - previous.x, point.y - previous.y))
  if (g.mode === 'draw') setDraft(zoneFrom(size, view, g.start, point))
}

function slide(g: Gesture, event: PointerEvent<HTMLElement>, surface: Surface) {
  const previous = g.pointers.get(event.pointerId)
  if (!previous) return
  const point = pointOf(event)
  if (g.mode === 'pinch') return pinchWith(g, event.pointerId, point, surface)
  // While it is still a tap the start stays where the finger went down.
  if (g.mode !== 'pending' || farFrom(point, g.start)) g.pointers.set(event.pointerId, point)
  dragTo(g, previous, point, surface)
}

/** What the gesture leaves when the finger lifts: a zone, or else a tap on a word. */
function conclude(g: Gesture, point: Point, { size, view, words, onWord, onZone }: Surface) {
  if (g.mode !== 'pending' && g.mode !== 'draw') return
  const zone = g.mode === 'draw' ? zoneFrom(size, view, g.start, point) : null
  if (zone) return onZone(zone)
  const word = wordAt(words, view, g.start)
  if (word) onWord(word.id)
}

function release(g: Gesture, id: number, { setDraft }: Surface) {
  g.pointers.delete(id)
  g.mode = 'done'
  setDraft(null)
}

function lift(g: Gesture, event: PointerEvent<HTMLElement>, surface: Surface) {
  if (!g.pointers.has(event.pointerId)) return
  conclude(g, pointOf(event), surface)
  release(g, event.pointerId, surface)
}

export function usePhotoGestures({ photo, words, moving, onWord, onZone }: Input) {
  const [stage, stageRef] = useStageSize()
  const [camera, change] = useCamera(photo?.url)
  const [draft, setDraft] = useState<Box | null>(null)
  const gesture = useRef<Gesture>({ pointers: new Map(), start: { x: 0, y: 0 }, mode: 'done' })
  const size = photo ?? NO_PHOTO
  const view = viewOf(size, stage, camera)
  const surface: Surface = { size, stage, view, words, moving, change, setDraft, onWord, onZone }

  return {
    stageRef,
    view,
    /** Screen pixels per photo pixel with the whole photo in sight. */
    fit: viewOf(size, stage, FIT).scale,
    draft,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => press(gesture.current, event, surface),
      onPointerMove: (event: PointerEvent<HTMLElement>) => slide(gesture.current, event, surface),
      onPointerUp: (event: PointerEvent<HTMLElement>) => lift(gesture.current, event, surface),
      onPointerCancel: (event: PointerEvent<HTMLElement>) => release(gesture.current, event.pointerId, surface),
    },
    zoomIn: () => change((c) => zoomCentered(size, stage, c, ZOOM_STEP)),
    zoomOut: () => change((c) => zoomCentered(size, stage, c, 1 / ZOOM_STEP)),
    reveal: (box: Box) => change((c) => reveal(size, stage, c, box)),
  }
}
