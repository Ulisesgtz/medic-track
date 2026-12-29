import { findLines } from './findLines'
import { clampBox, padBox } from './geometry'
import { readRegion, type RegionReading } from './readRegion'
import type { Box, LoadedPhoto, Size, ZoneDeps } from './types'

// specs/113: a marked zone is read three ways, because a finger is not exact and the engine is sensitive to the size.

/** A region drawn by finger is taken to have this share of its letters' height as air on every side. */
const AIR = 0.25
const LARGE_LETTER = 96
/** Around the zone, this share of its height is looked at to complete cut letters. */
const CONTEXT = 0.35
/** The size of the picture the lines are looked for in. */
const MAP_HEIGHT = 320
const MAP_MAX_WIDTH = 2000
const LINE_AIR = 0.25
const MAX_LINES = 4

/** The lines of letters of the zone and the ink around them, in pixels of the photo. */
async function snap(photo: LoadedPhoto, zone: Box, { grays }: ZoneDeps) {
  const around = padBox(zone, CONTEXT, photo)
  const scale = Math.min(MAP_HEIGHT / around.height, MAP_MAX_WIDTH / around.width)
  const size: Size = { width: Math.max(1, Math.round(around.width * scale)), height: Math.max(1, Math.round(around.height * scale)) }
  const inMap = { left: (zone.left - around.left) * scale, top: (zone.top - around.top) * scale, width: zone.width * scale, height: zone.height * scale }
  const { lines, rest } = findLines({ gray: await grays(photo.image, around, size), ...size }, inMap)
  const toPhoto = (box: Box) => ({ left: around.left + box.left / scale, top: around.top + box.top / scale, width: box.width / scale, height: box.height / scale })
  return { lines: lines.map(toPhoto), rest: rest.map(toPhoto) }
}

/** Each line read by itself with everything else erased; null when there is no line or it cannot be done. */
async function readAdjusted(photo: LoadedPhoto, zone: Box, deps: ZoneDeps): Promise<RegionReading | null> {
  try {
    const { lines, rest } = await snap(photo, zone, deps)
    const read: RegionReading[] = []
    for (const line of lines.slice(0, MAX_LINES)) read.push(await readRegion(photo, padBox(line, LINE_AIR, photo), line.height, deps, { erase: rest }))
    if (read.length === 0) return null
    return { text: read.map((r) => r.text).join(' '), confidence: Math.min(...read.map((r) => r.confidence)) }
  } catch {
    return null
  }
}

/** The zone as it is, the same with larger letters, and adjusted to its lines (null if not possible); none outside the photo. */
export async function readZone(photo: LoadedPhoto, marked: Box, deps: ZoneDeps): Promise<(RegionReading | null)[]> {
  const zone = clampBox(marked, photo)
  if (zone.width < 1 || zone.height < 1) return []
  const letterHeight = zone.height / (1 + 2 * AIR)
  const plain = await readRegion(photo, zone, letterHeight, deps)
  const large = await readRegion(photo, zone, letterHeight, deps, { letter: LARGE_LETTER })
  return [plain, large, await readAdjusted(photo, zone, deps)]
}
