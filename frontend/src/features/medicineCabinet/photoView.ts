import { clampBox, toPhotoPoint, toScreenBox, type Point, type ScreenView } from './boxReader/geometry'
import type { Box, DetectedWord, Size } from './boxReader/types'

// specs/113 research R5: the arithmetic of looking at the photo (zoom, move, limits) and of what a finger points at. Pure.

/** How close the parent looks: the zoom over the whole photo, and the point of the photo in the middle of the stage. */
export interface Camera {
  zoom: number
  center: Point | null
}

export const FIT: Camera = { zoom: 1, center: null }

const MAX_ZOOM = 6
/** A tap picks a word this close, in screen pixels. */
const REACH = 22
/** A drag shorter than this on both sides is a tap. */
export const MIN_ZONE = 10
/** A finger's width in screen pixels: a zone is at least this tall, so that a flat stroke over a word takes its letters. */
const FINGER = 44

const between = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
const middleOf = (stage: Size): Point => ({ x: stage.width / 2, y: stage.height / 2 })

/** One axis: centered while the photo fits, else without leaving a gap. */
function place(stage: number, photo: number, center: number, scale: number): number {
  const size = photo * scale
  return size <= stage ? (stage - size) / 2 : between(stage / 2 - center * scale, stage - size, 0)
}

export function viewOf(photo: Size, stage: Size, camera: Camera): ScreenView {
  const fit = Math.min(stage.width / photo.width, stage.height / photo.height)
  const scale = fit * camera.zoom
  const center = camera.center ?? { x: photo.width / 2, y: photo.height / 2 }
  return { scale, left: place(stage.width, photo.width, center.x, scale), top: place(stage.height, photo.height, center.y, scale) }
}

/** The camera that leaves the photo's `point` at `screen`, as far as the limits allow. */
function cameraAt(photo: Size, stage: Size, zoom: number, point: Point, screen: Point): Camera {
  const scale = viewOf(photo, stage, { zoom, center: null }).scale
  if (!scale) return FIT
  const middle = middleOf(stage)
  const wanted = { x: point.x + (middle.x - screen.x) / scale, y: point.y + (middle.y - screen.y) / scale }
  // Kept as what is really in the middle, so that moving back from an edge moves at once.
  return { zoom, center: toPhotoPoint(viewOf(photo, stage, { zoom, center: wanted }), middle) }
}

/** Zooms by `factor`, taking what is under `from` to `to`. */
export function zoomAt(photo: Size, stage: Size, camera: Camera, factor: number, from: Point, to: Point = from): Camera {
  const point = toPhotoPoint(viewOf(photo, stage, camera), from)
  return cameraAt(photo, stage, between(camera.zoom * factor, 1, MAX_ZOOM), point, to)
}

export const zoomCentered = (photo: Size, stage: Size, camera: Camera, factor: number) => zoomAt(photo, stage, camera, factor, middleOf(stage))

export function panBy(photo: Size, stage: Size, camera: Camera, dx: number, dy: number): Camera {
  const middle = middleOf(stage)
  return zoomAt(photo, stage, camera, 1, middle, { x: middle.x + dx, y: middle.y + dy })
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const halfway = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Two fingers: how much they part zooms, how their middle travels moves. */
export function pinch(photo: Size, stage: Size, camera: Camera, before: [Point, Point], after: [Point, Point]): Camera {
  const spread = apart(...before)
  return zoomAt(photo, stage, camera, spread ? apart(...after) / spread : 1, halfway(...before), halfway(...after))
}

function inSight(stage: Size, box: Box): boolean {
  return box.left >= 0 && box.top >= 0 && box.left + box.width <= stage.width && box.top + box.height <= stage.height
}

/** The camera that shows that box of the photo; the same one when it is already in sight. */
export function reveal(photo: Size, stage: Size, camera: Camera, box: Box): Camera {
  if (inSight(stage, toScreenBox(viewOf(photo, stage, camera), box))) return camera
  return cameraAt(photo, stage, camera.zoom, { x: box.left + box.width / 2, y: box.top + box.height / 2 }, middleOf(stage))
}

function distanceTo(box: Box, { x, y }: Point): number {
  return Math.hypot(Math.max(box.left - x, 0, x - box.left - box.width), Math.max(box.top - y, 0, y - box.top - box.height))
}

/** The word closest to the finger, within reach; between two under it, the smaller. */
export function wordAt(words: DetectedWord[], view: ScreenView, point: Point): DetectedWord | undefined {
  // Nothing is on screen until the stage has a size.
  if (!view.scale) return undefined
  const near = words.map((word) => ({ word, far: distanceTo(toScreenBox(view, word.box), point), area: word.box.width * word.box.height }))
  return near.filter((n) => n.far <= REACH).sort((a, b) => a.far - b.far || a.area - b.area)[0]?.word
}

/** The zone of the photo a drag marks, or null when it is too small to be one (or outside the photo). As wide as drawn. */
export function zoneFrom(photo: Size, view: ScreenView, from: Point, to: Point): Box | null {
  if (Math.abs(to.x - from.x) < MIN_ZONE && Math.abs(to.y - from.y) < MIN_ZONE) return null
  const a = toPhotoPoint(view, from)
  const b = toPhotoPoint(view, to)
  const height = Math.max(Math.abs(b.y - a.y), FINGER / view.scale)
  const zone = clampBox({ left: Math.min(a.x, b.x), top: (a.y + b.y - height) / 2, width: Math.abs(b.x - a.x), height }, photo)
  return zone.width > 0 && zone.height > 0 ? zone : null
}
