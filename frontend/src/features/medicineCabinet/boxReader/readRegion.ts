import { clampBox, orderForReading, padBox } from './geometry'
import { PAGE_MODE, type Box, type DetectedWord, type LoadedPhoto, type ReaderDeps, type Selection } from './types'

// specs/113 research R2: read only what the parent pointed at, from the full photo, with the crop prepared for the engine.

const LETTER_HEIGHT = 64
const MARGIN = 16
const MAX_SIDE = 3000
const SURE = 60
/** The air around a tapped word; a region drawn by finger is taken to have the same around its letters. */
const AIR = 0.25
const OTHER_MODES = [PAGE_MODE.singleWord, PAGE_MODE.singleBlock]

export interface RegionReading {
  text: string
  confidence: number
}

const better = (a: RegionReading, b: RegionReading) => (b.text && (!a.text || b.confidence > a.confidence) ? b : a)

/** Reads `crop` as one line, scaled so letters `letterHeight` tall come out about 64 px; tries other modes when unsure. */
export async function readRegion(photo: LoadedPhoto, crop: Box, letterHeight: number, { render, recognize }: ReaderDeps): Promise<RegionReading> {
  const scale = Math.min(LETTER_HEIGHT / letterHeight, MAX_SIDE / Math.max(crop.width, crop.height))
  const side = (pixels: number) => Math.max(1, Math.round(pixels * scale))
  const copy = await render(photo.image, { crop, width: side(crop.width), height: side(crop.height), margin: MARGIN, stretch: true })
  const read = async (mode: (typeof PAGE_MODE)[keyof typeof PAGE_MODE]): Promise<RegionReading> => {
    const { text, confidence } = await recognize(copy, mode)
    // Only symbols is nothing read.
    return { text: /[\p{L}\p{N}]/u.test(text) ? text.trim() : '', confidence }
  }
  let best = await read(PAGE_MODE.singleLine)
  if (best.text && best.confidence >= SURE) return best
  for (const mode of OTHER_MODES) best = better(best, await read(mode))
  return best
}

/** A tapped word read again from the full photo; the detected text stays when nothing better comes out. */
async function readWord(photo: LoadedPhoto, word: DetectedWord, deps: ReaderDeps): Promise<string> {
  try {
    const { text } = await readRegion(photo, padBox(word.box, AIR, photo), word.box.height, deps)
    return text || word.text
  } catch {
    return word.text
  }
}

async function readMarked(photo: LoadedPhoto, marked: Box, deps: ReaderDeps): Promise<string> {
  const crop = clampBox(marked, photo)
  if (crop.width < 1 || crop.height < 1) return ''
  return (await readRegion(photo, crop, crop.height / (1 + 2 * AIR), deps)).text
}

/** The text of what the parent pointed at: the chosen words in reading order, or the marked region. */
export async function readSelection(photo: LoadedPhoto, words: DetectedWord[], selection: Selection, deps: ReaderDeps): Promise<string> {
  if (selection.kind === 'region') return readMarked(photo, selection.box, deps)
  const chosen = orderForReading(words.filter((w) => selection.ids.includes(w.id)))
  const read: string[] = []
  for (const word of chosen) read.push(await readWord(photo, word, deps))
  return read.join(' ')
}
