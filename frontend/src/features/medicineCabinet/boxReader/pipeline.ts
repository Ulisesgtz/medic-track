import { bestRotation, needsRotationProbe, rotatedCopy, type Rotation } from '../../consultations/orientation'
import { MAX_OCR_SIDE, uprightForOcr } from '../../consultations/uprightPhoto'
import { renderCopy, sizeOf } from './canvas'
import { detectWords, type Detection } from './detectWords'
import { PAGE_MODE, type LoadedPhoto, type ReaderDeps } from './types'

// The steps of specs/113 without React, so the hook and scripts/medir-lectura-cajas.mjs run the same code.

type Engine = Pick<ReaderDeps, 'recognize'>

async function sized(image: Blob): Promise<LoadedPhoto | null> {
  const size = await sizeOf(image)
  return size && { image, ...size }
}

/** The upright copy of the chosen file, or null when this browser cannot show it (R7). */
export async function loadPhoto(file: File): Promise<LoadedPhoto | null> {
  return sized(await uprightForOcr(file))
}

export async function turnPhoto(photo: LoadedPhoto, degrees: Rotation): Promise<LoadedPhoto | null> {
  const image = await rotatedCopy(photo.image, degrees, MAX_OCR_SIDE)
  return image && sized(image)
}

/** The orientation that reads well, when the photo as it is does not; null to keep it. */
async function betterSide(photo: LoadedPhoto, { recognize }: Engine, stillCurrent: () => boolean) {
  const best = await bestRotation(photo.image, {
    rotate: rotatedCopy,
    openWorker: async () => ({
      score: async (image) => (await recognize(image, PAGE_MODE.sparseText)).confidence,
      // The reader stays open: it is the only one.
      terminate: async () => undefined,
    }),
    stillCurrent,
  })
  return best && stillCurrent() ? turnPhoto(photo, best.degrees) : null
}

export interface DetectOptions {
  /** Look for a better orientation when the photo reads badly (not after the parent turned it by hand). */
  probe: boolean
  /** False once a newer photo superseded this one. */
  stillCurrent: () => boolean
}

export interface Detected extends Detection {
  /** The photo the words are on: the same one, or the turned one. */
  photo: LoadedPhoto
}

export async function detectPhoto(photo: LoadedPhoto, engine: Engine, { probe, stillCurrent }: DetectOptions): Promise<Detected> {
  const deps = { render: renderCopy, recognize: engine.recognize }
  const first = { photo, ...(await detectWords(photo, deps)) }
  if (!probe || !needsRotationProbe(first.confidence) || !stillCurrent()) return first
  try {
    const turned = await betterSide(photo, engine, stillCurrent)
    return turned ? { photo: turned, ...(await detectWords(turned, deps)) } : first
  } catch {
    return first
  }
}
