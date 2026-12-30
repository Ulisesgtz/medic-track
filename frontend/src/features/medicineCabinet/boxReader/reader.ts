import { OCR_CORE_PATH, OCR_LANG_PATH, OCR_WORKER_PATH } from '../../consultations/ocrAssets'
import type { PageMode, ReaderDeps, Recognition } from './types'

// specs/113 research R3: one engine worker kept open while the parent chooses, in the browser. The worker has a state (the
// segmentation mode), so setting it and reading are done one request at a time.

export interface Reader {
  recognize: ReaderDeps['recognize']
  /** Ends the worker; readings in progress or waiting are rejected. */
  close: () => void
}

async function startWorker(onProgress: (progress: number) => void) {
  // Loaded when first used, so the library stays in its own chunk.
  const { default: Tesseract } = await import('tesseract.js')
  return Tesseract.createWorker('spa', 1, {
    workerPath: OCR_WORKER_PATH,
    corePath: OCR_CORE_PATH,
    langPath: OCR_LANG_PATH,
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress(message.progress)
    },
  })
}

type Worker = Awaited<ReturnType<typeof startWorker>>

export function openReader(onProgress: (progress: number) => void): Reader {
  let worker: Promise<Worker> | null = null
  let closed = false
  let queue: Promise<unknown> = Promise.resolve()
  let end: (reason: Error) => void = () => undefined
  const ended = new Promise<never>((_, reject) => (end = reject))
  ended.catch(() => undefined)

  function opened() {
    worker ??= startWorker(onProgress).catch((error: unknown) => {
      worker = null
      throw error
    })
    return worker
  }

  async function read(image: Blob, mode: PageMode): Promise<Recognition> {
    if (closed) throw new Error('closed')
    const engine = await opened()
    await engine.setParameters({ tessedit_pageseg_mode: mode as import('tesseract.js').PSM })
    const { data } = await engine.recognize(image, {}, { blocks: true })
    return { text: data.text, confidence: data.confidence, blocks: data.blocks }
  }

  return {
    recognize(image, mode) {
      const turn = queue.then(() => Promise.race([ended, read(image, mode)]))
      queue = turn.catch(() => undefined)
      return Promise.race([ended, turn])
    },
    close() {
      closed = true
      end(new Error('closed'))
      worker?.then((engine) => engine.terminate()).catch(() => undefined)
    },
  }
}
