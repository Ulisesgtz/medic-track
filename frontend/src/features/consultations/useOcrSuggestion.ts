import { useRef, useState } from 'react'
import { MAX_OCR_SIDE, uprightForOcr } from './uprightPhoto'
import { bestRotation, needsRotationProbe, rotatedCopy } from './orientation'
import { OCR_CORE_PATH, OCR_LANG_PATH, OCR_WORKER_PATH } from './ocrAssets'

const ocrAssets = { workerPath: OCR_WORKER_PATH, corePath: OCR_CORE_PATH, langPath: OCR_LANG_PATH }

type Logger = (message: { status: string; progress: number }) => void
type Tesseract = typeof import('tesseract.js')

interface Reading {
  text: string
  confidence: number | undefined
}

/** One reading of an image. */
async function readImage(tesseract: Tesseract, image: Blob | File, logger: Logger): Promise<Reading> {
  const result = await tesseract.recognize(image, 'spa', { ...ocrAssets, logger })
  return { text: result.data.text.trim(), confidence: result.data.confidence }
}

/** One worker for the small orientation probes; they never move the progress bar. */
async function openProbeWorker(tesseract: Tesseract) {
  const worker = await tesseract.createWorker('spa', 1, { ...ocrAssets, logger: () => undefined })
  return {
    score: async (image: Blob) => (await worker.recognize(image)).data.confidence,
    terminate: async () => {
      await worker.terminate()
    },
  }
}

/**
 * Reads the upright copy; if the engine is unsure (the text may run sideways in the pixels, no EXIF involved) tries the
 * photo turned 90, 270 and 180 degrees on a small copy and, when one reads well, reads that one in full. Any failure
 * in the extra steps keeps the first reading.
 */
async function readOriented(tesseract: Tesseract, image: Blob | File, logger: Logger, stillCurrent: () => boolean): Promise<Reading> {
  const first = await readImage(tesseract, image, logger)
  if (!needsRotationProbe(first.confidence) || !stillCurrent()) return first
  const best = await bestRotation(image, { rotate: rotatedCopy, openWorker: () => openProbeWorker(tesseract), stillCurrent })
  if (!best || !stillCurrent()) return first
  try {
    const rotated = await rotatedCopy(image, best.degrees, MAX_OCR_SIDE)
    return rotated ? await readImage(tesseract, rotated, logger) : first
  } catch {
    return first
  }
}

/**
 * Runs OCR on a prescription photo entirely in the browser via tesseract.js
 * (research.md — the photo never reaches any third-party service). Exposes
 * the extracted text as an editable suggestion and the reading progress
 * (0–1) for the "Leyendo receta" bar; a failed or empty result never blocks
 * the rest of the form (FR-007).
 */
export function useOcrSuggestion() {
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  // Bumped on every call so a slow, superseded run's result never
  // overwrites a newer one if the parent quickly swaps the selected photo.
  const requestIdRef = useRef(0)

  async function runOcr(file: File) {
    const requestId = ++requestIdRef.current
    setIsRunning(true)
    setProgress(0)
    // The previous photo's suggestion is gone from the moment a new photo is chosen, not when its reading ends.
    setSuggestion(null)
    try {
      const { default: Tesseract } = await import('tesseract.js')
      const logger: Logger = (message) => {
        if (requestId === requestIdRef.current && message.status === 'recognizing text') {
          setProgress(message.progress)
        }
      }
      // iPhone photos are stored sideways with an EXIF tag the engine ignores: read an upright copy.
      const image = await uprightForOcr(file)
      const { text } = await readOriented(Tesseract, image, logger, () => requestId === requestIdRef.current)
      if (requestId !== requestIdRef.current) return // superseded by a newer photo
      setSuggestion(text.length > 0 ? text : null)
    } catch {
      // FR-007: OCR failure is not fatal — the form stays fully usable
      // manually, we just have no suggestion to offer.
      if (requestId === requestIdRef.current) {
        setSuggestion(null)
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsRunning(false)
        setProgress(1)
      }
    }
  }

  return { suggestion, isRunning, progress, runOcr }
}
