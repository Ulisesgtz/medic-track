import type { Box } from './types'

// specs/113: which lines of letters the marked zone is about. Pure: it works on the grays of a small picture of the zone
// and what surrounds it, so that letters the finger cut are completed and neighbor print can be erased.

export interface GrayMap {
  gray: Uint8Array
  width: number
  height: number
}

export interface Lines {
  /** The lines of letters, from the top. */
  lines: Box[]
  /** Pieces of ink that belong to none of them. */
  rest: Box[]
}

/** Smaller pieces are noise. */
const MIN_AREA = 12
/** A letter of what was marked is at least this share of the zone's height. */
const MIN_HEIGHT_OF_ZONE = 0.15
/** A piece touching the edge of the picture and this tall or wide (share of the picture) is a frame, not a letter. */
const FRAME_HEIGHT = 0.8
const FRAME_WIDTH = 0.6
/** Letters under this share of the tallest one are small print. */
const OF_TALLEST = 0.45
/** Two letters are on the same line when they overlap vertically by more than this share of the shorter one. */
const SAME_LINE = 0.5
/** Ink this close to a line (share of its height) is part of it: a dot, an accent. */
const NEAR_LINE = 0.1

/** A piece of ink or a line; `right` and `bottom` are the first pixels outside. */
interface Piece {
  left: number
  top: number
  right: number
  bottom: number
}

const heightOf = (p: Piece) => p.bottom - p.top
const centerX = (p: Piece) => (p.left + p.right) / 2
const centerY = (p: Piece) => (p.top + p.bottom) / 2

/** Otsu's threshold: the gray that best separates the picture in two. */
function threshold(gray: Uint8Array): number {
  const histogram = new Array<number>(256).fill(0)
  for (const value of gray) histogram[value]++
  const total = histogram.reduce((sum, count, value) => sum + count * value, 0)
  let below = 0
  let sumBelow = 0
  let best = -1
  let found = 0
  for (let value = 0; value < 256; value++) {
    below += histogram[value]
    if (below === 0 || below === gray.length) continue
    sumBelow += value * histogram[value]
    const apart = sumBelow / below - (total - sumBelow) / (gray.length - below)
    const variance = below * (gray.length - below) * apart * apart
    if (variance > best) {
      best = variance
      found = value
    }
  }
  return found
}

const holds = (box: Box, x: number, y: number) => x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height

/** Which pixels are ink: the background is what most of the marked zone is, light or dark. */
function inkOf({ gray, width }: GrayMap, zone: Box): (i: number) => boolean {
  const cut = threshold(gray)
  let light = 0
  let inside = 0
  gray.forEach((value, i) => {
    if (!holds(zone, i % width, Math.floor(i / width))) return
    inside++
    if (value > cut) light++
  })
  return light * 2 >= inside ? (i) => gray[i] <= cut : (i) => gray[i] > cut
}

/** The pixels beside `i`, above and below it, without leaving the picture. */
function neighbors(i: number, { width, height }: GrayMap): number[] {
  const x = i % width
  const y = (i - x) / width
  const found: number[] = []
  if (x > 0) found.push(i - 1)
  if (x < width - 1) found.push(i + 1)
  if (y > 0) found.push(i - width)
  if (y < height - 1) found.push(i + width)
  return found
}

/** Gathers the ink joined to `start`, marking it as seen. */
function pieceAt(start: number, map: GrayMap, ink: (i: number) => boolean, seen: Uint8Array) {
  const piece = { left: map.width, top: map.height, right: 0, bottom: 0, area: 0 }
  const pending = [start]
  seen[start] = 1
  while (pending.length > 0) {
    const i = pending.pop()!
    const x = i % map.width
    const y = (i - x) / map.width
    piece.area++
    piece.left = Math.min(piece.left, x)
    piece.top = Math.min(piece.top, y)
    piece.right = Math.max(piece.right, x + 1)
    piece.bottom = Math.max(piece.bottom, y + 1)
    for (const j of neighbors(i, map)) {
      if (seen[j] || !ink(j)) continue
      seen[j] = 1
      pending.push(j)
    }
  }
  return piece
}

function piecesOf(map: GrayMap, ink: (i: number) => boolean): Piece[] {
  const seen = new Uint8Array(map.gray.length)
  const pieces: Piece[] = []
  for (let i = 0; i < map.gray.length; i++) {
    if (seen[i] || !ink(i)) continue
    const piece = pieceAt(i, map, ink, seen)
    if (piece.area >= MIN_AREA) pieces.push(piece)
  }
  return pieces
}

function isFrame(p: Piece, { width, height }: GrayMap): boolean {
  const touches = p.left === 0 || p.top === 0 || p.right === width || p.bottom === height
  return touches && (heightOf(p) > height * FRAME_HEIGHT || p.right - p.left > width * FRAME_WIDTH)
}

/** A piece that can be a letter of what was marked. */
const isMarked = (p: Piece, map: GrayMap, zone: Box) => !isFrame(p, map) && holds(zone, centerX(p), centerY(p)) && heightOf(p) >= zone.height * MIN_HEIGHT_OF_ZONE

const overlap = (a: Piece, b: Piece) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)

/** The letters that are not small print, gathered in lines from the top. */
function linesOf(letters: Piece[]): Piece[] {
  const tallest = Math.max(0, ...letters.map(heightOf))
  const big = letters.filter((p) => heightOf(p) >= tallest * OF_TALLEST).sort((a, b) => centerY(a) - centerY(b))
  const lines: Piece[] = []
  for (const letter of big) {
    const line = lines.find((l) => overlap(l, letter) > SAME_LINE * Math.min(heightOf(l), heightOf(letter)))
    if (!line) {
      lines.push({ ...letter })
      continue
    }
    line.left = Math.min(line.left, letter.left)
    line.top = Math.min(line.top, letter.top)
    line.right = Math.max(line.right, letter.right)
    line.bottom = Math.max(line.bottom, letter.bottom)
  }
  return lines.sort((a, b) => a.top - b.top)
}

function near(line: Piece, p: Piece): boolean {
  const air = heightOf(line) * NEAR_LINE
  const x = centerX(p)
  const y = centerY(p)
  return x >= line.left - air && x <= line.right + air && y >= line.top - air && y <= line.bottom + air
}

const boxOf = (p: Piece): Box => ({ left: p.left, top: p.top, width: p.right - p.left, height: heightOf(p) })

/** `zone` is what the parent marked, in pixels of the picture. */
export function findLines(map: GrayMap, zone: Box): Lines {
  const pieces = piecesOf(map, inkOf(map, zone))
  const lines = linesOf(pieces.filter((p) => isMarked(p, map, zone)))
  if (lines.length === 0) return { lines: [], rest: [] }
  const rest = pieces.filter((p) => !lines.some((line) => near(line, p)))
  return { lines: lines.map(boxOf), rest: rest.map(boxOf) }
}
