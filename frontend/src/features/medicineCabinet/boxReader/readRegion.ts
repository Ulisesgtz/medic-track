import { PAGE_MODE, type Box, type LoadedPhoto, type ReaderDeps } from './types'

// specs/113 research R2: read only one crop of the full photo, prepared for the engine.

const LETTER_HEIGHT = 64
const MARGIN = 16
const MAX_SIDE = 3000
const SURE = 60
const OTHER_MODES = [PAGE_MODE.singleWord, PAGE_MODE.singleBlock]

export interface RegionReading {
  text: string
  confidence: number
}

interface Options {
  /** How tall the letters should come out. */
  letter?: number
  /** Parts of the photo to paint over before reading. */
  erase?: Box[]
}

const better = (a: RegionReading, b: RegionReading) => (b.text && (!a.text || b.confidence > a.confidence) ? b : a)

/** Reads `crop` as one line, scaled so letters `letterHeight` tall come out about 64 px; tries other modes when unsure. */
export async function readRegion(photo: LoadedPhoto, crop: Box, letterHeight: number, { render, recognize }: ReaderDeps, { letter = LETTER_HEIGHT, erase }: Options = {}): Promise<RegionReading> {
  const scale = Math.min(letter / letterHeight, MAX_SIDE / Math.max(crop.width, crop.height))
  const side = (pixels: number) => Math.max(1, Math.round(pixels * scale))
  const copy = await render(photo.image, { crop, width: side(crop.width), height: side(crop.height), margin: MARGIN, stretch: true, erase })
  const read = async (mode: (typeof PAGE_MODE)[keyof typeof PAGE_MODE]): Promise<RegionReading> => {
    const { text, confidence } = await recognize(copy, mode)
    return { text: text.trim(), confidence }
  }
  let best = await read(PAGE_MODE.singleLine)
  if (best.text && best.confidence >= SURE) return best
  for (const mode of OTHER_MODES) best = better(best, await read(mode))
  return best
}
