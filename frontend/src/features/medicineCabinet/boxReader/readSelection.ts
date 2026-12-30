import { chooseReading } from './chooseReading'
import { orderForReading, padBox } from './geometry'
import { parseReading } from './parseReading'
import { readRegion } from './readRegion'
import { readZone } from './readZone'
import type { DetectedWord, LoadedPhoto, Reading, ReaderDeps, Selection, Target, ZoneDeps } from './types'

/** The air around a tapped word. */
const AIR = 0.25

/** A tapped word read again from the full photo; the detected text stays when nothing better comes out. */
async function readWord(photo: LoadedPhoto, word: DetectedWord, deps: ReaderDeps): Promise<string> {
  try {
    const { text } = await readRegion(photo, padBox(word.box, AIR, photo), word.box.height, deps)
    return text || word.text
  } catch {
    return word.text
  }
}

async function readWords(photo: LoadedPhoto, words: DetectedWord[], deps: ReaderDeps): Promise<string> {
  const read: string[] = []
  for (const word of orderForReading(words)) read.push(await readWord(photo, word, deps))
  return read.join(' ')
}

/** The asked datum from what the parent pointed at (tapped words or a marked region), or null. */
export async function readSelection(photo: LoadedPhoto, words: DetectedWord[], selection: Selection, target: Target, deps: ZoneDeps): Promise<Reading | null> {
  if (selection.kind === 'words') return parseReading(target, await readWords(photo, words.filter((w) => selection.ids.includes(w.id)), deps))
  const readings = await readZone(photo, selection.box, deps)
  return chooseReading(target, readings.filter((r) => r !== null))
}
