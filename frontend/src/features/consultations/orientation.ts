/** Below this engine confidence (0-100) the photo may be lying on its side: try the other orientations. */
export const LOW_CONFIDENCE = 60
/** The long side of the small copy used to compare orientations: fast, and enough to tell text from garbage. */
export const PROBE_SIDE = 1000
/** The orientations to try after the photo as it is, in order. */
export const PROBE_ROTATIONS = [90, 270, 180] as const

export type Rotation = (typeof PROBE_ROTATIONS)[number]

export interface Probe {
  degrees: Rotation
  confidence: number
}

/** Something that scores how well the engine reads an image (the confidence, 0-100). */
export interface ProbeWorker {
  score(image: Blob): Promise<number>
  terminate(): Promise<void>
}

/** True when the first reading is poor enough to look for a better orientation (no number = nothing to judge). */
export function needsRotationProbe(confidence: number | undefined): boolean {
  return typeof confidence === 'number' && confidence < LOW_CONFIDENCE
}

/**
 * The image turned `degrees` clockwise, scaled so its long side is at most `maxSide`. Runs in the browser; nothing
 * leaves the phone. Never throws: any failure (no decoder, no canvas) returns null.
 */
export async function rotatedCopy(image: Blob, degrees: Rotation, maxSide: number): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(image)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const sideways = degrees !== 180
    const canvas = document.createElement('canvas')
    canvas.width = sideways ? height : width
    canvas.height = sideways ? width : height
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close?.()
      return null
    }
    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate((degrees * Math.PI) / 180)
    context.drawImage(bitmap, -width / 2, -height / 2, width, height)
    bitmap.close?.()
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  } catch {
    return null
  }
}

interface ProbeDeps {
  rotate: (image: Blob, degrees: Rotation, maxSide: number) => Promise<Blob | null>
  openWorker: () => Promise<ProbeWorker>
  /** False once a newer photo superseded this request: stop working. */
  stillCurrent: () => boolean
}

async function scoreRotation(image: Blob, degrees: Rotation, worker: ProbeWorker, rotate: ProbeDeps['rotate']): Promise<Probe | null> {
  try {
    const copy = await rotate(image, degrees, PROBE_SIDE)
    if (!copy) return null
    const confidence = await worker.score(copy)
    return Number.isFinite(confidence) ? { degrees, confidence } : null
  } catch {
    return null
  }
}

async function closeQuietly(worker: ProbeWorker): Promise<void> {
  try {
    await worker.terminate()
  } catch {
    // Nothing to do: the worker is gone either way.
  }
}

async function bestOfProbes(image: Blob, worker: ProbeWorker, { rotate, stillCurrent }: ProbeDeps): Promise<Probe | null> {
  let best: Probe | null = null
  for (const degrees of PROBE_ROTATIONS) {
    if (!stillCurrent()) break
    const probe = await scoreRotation(image, degrees, worker, rotate)
    if (probe && (!best || probe.confidence > best.confidence)) best = probe
  }
  return best
}

/**
 * Compares the image turned 90, 270 and 180 degrees on a small copy and returns the best orientation if it reaches
 * {@link LOW_CONFIDENCE}; null when none does or anything fails (the caller then keeps its first reading).
 */
export async function bestRotation(image: Blob, deps: ProbeDeps): Promise<Probe | null> {
  let worker: ProbeWorker
  try {
    worker = await deps.openWorker()
  } catch {
    return null
  }
  try {
    const best = await bestOfProbes(image, worker, deps)
    return best && best.confidence >= LOW_CONFIDENCE ? best : null
  } finally {
    await closeQuietly(worker)
  }
}
