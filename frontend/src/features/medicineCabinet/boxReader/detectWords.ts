import { numberLines, scaleBox } from './geometry'
import { PAGE_MODE, type DetectedWord, type LoadedPhoto, type OcrBlock, type OcrWordBox, type ReaderDeps } from './types'

// specs/113 research R1: a first reading of a small gray copy as scattered text, to mark the words on the photo.

const DETECT_SIDE = 1200
const MIN_CONFIDENCE = 40
/** A number of any length («2» g/100 ml) or at least 2 letters. */
const USEFUL = /\p{N}|\p{L}.*\p{L}/u

export interface Detection {
  words: DetectedWord[]
  /** The engine's confidence in the whole reading (0-100): low may mean the photo lies on its side. */
  confidence: number
}

const worthShowing = (word: OcrWordBox) => word.confidence >= MIN_CONFIDENCE && USEFUL.test(word.text)

const wordsIn = (blocks: OcrBlock[] | null) => (blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))

export async function detectWords(photo: LoadedPhoto, { render, recognize }: ReaderDeps): Promise<Detection> {
  const scale = Math.min(1, DETECT_SIDE / Math.max(photo.width, photo.height))
  const small = { width: Math.round(photo.width * scale), height: Math.round(photo.height * scale) }
  const crop = { left: 0, top: 0, width: photo.width, height: photo.height }
  const copy = await render(photo.image, { crop, ...small, margin: 0, stretch: false })
  const { blocks, confidence } = await recognize(copy, PAGE_MODE.sparseText)
  const kept = wordsIn(blocks).filter(worthShowing)
  const boxes = kept.map(({ bbox }) => scaleBox({ left: bbox.x0, top: bbox.y0, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0 }, small, photo))
  const lines = numberLines(boxes)
  const words = kept.map((w, id) => ({ id, text: w.text.trim(), confidence: w.confidence, line: lines[id], box: boxes[id] }))
  return { words, confidence }
}
