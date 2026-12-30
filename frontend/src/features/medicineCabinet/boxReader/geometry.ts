import type { Box, DetectedWord, Size } from './types'

/** The same box in an image of another size. */
export function scaleBox(box: Box, from: Size, to: Size): Box {
  const x = to.width / from.width
  const y = to.height / from.height
  return { left: box.left * x, top: box.top * y, width: box.width * x, height: box.height * y }
}

const between = (value: number, max: number) => Math.min(Math.max(value, 0), max)

/** The part of the box that is inside the image. */
export function clampBox(box: Box, bounds: Size): Box {
  const left = between(box.left, bounds.width)
  const top = between(box.top, bounds.height)
  return { left, top, width: between(box.left + box.width, bounds.width) - left, height: between(box.top + box.height, bounds.height) - top }
}

/** The box with some air on every side (a share of its height, so of the letter's size), without leaving the image. */
export function padBox(box: Box, ratio: number, bounds: Size): Box {
  const air = box.height * ratio
  return clampBox({ left: box.left - air, top: box.top - air, width: box.width + 2 * air, height: box.height + 2 * air }, bounds)
}

const middle = (box: Box) => box.top + box.height / 2

/**
 * The line each box sits on, numbered from the top. Decided by position: with scattered-text reading the engine's own
 * lines split words that are side by side.
 */
export function numberLines(boxes: Box[]): number[] {
  const lines = new Array<number>(boxes.length)
  const fromTop = boxes.map((_, i) => i).sort((a, b) => middle(boxes[a]) - middle(boxes[b]))
  let line = -1
  let first: Box | undefined
  for (const i of fromTop) {
    const box = boxes[i]
    if (!first || middle(box) - middle(first) > Math.min(box.height, first.height) / 2) {
      line++
      first = box
    }
    lines[i] = line
  }
  return lines
}

/** Reading order: line by line, then left to right. */
export function orderForReading(words: DetectedWord[]): DetectedWord[] {
  return [...words].sort((a, b) => a.line - b.line || a.box.left - b.box.left)
}

export interface Point {
  x: number
  y: number
}

/** Where the photo is drawn on its stage: screen pixels per photo pixel, and the place of its top left corner. */
export interface ScreenView {
  scale: number
  left: number
  top: number
}

/** A point of the stage in the photo's pixels. */
export function toPhotoPoint(view: ScreenView, point: Point): Point {
  if (!view.scale) return { x: 0, y: 0 }
  return { x: (point.x - view.left) / view.scale, y: (point.y - view.top) / view.scale }
}

/** A box of the photo as it shows on the stage. */
export function toScreenBox(view: ScreenView, box: Box): Box {
  return { left: view.left + box.left * view.scale, top: view.top + box.top * view.scale, width: box.width * view.scale, height: box.height * view.scale }
}
