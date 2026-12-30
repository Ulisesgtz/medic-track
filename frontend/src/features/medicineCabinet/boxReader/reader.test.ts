import { afterEach, describe, expect, it, vi } from 'vitest'
import { openReader } from './reader'
import { PAGE_MODE } from './types'
import { OCR_CORE_PATH, OCR_LANG_PATH, OCR_WORKER_PATH } from '../../consultations/ocrAssets'

vi.mock('tesseract.js', () => ({ default: { createWorker: vi.fn() } }))

async function fakeWorker() {
  const { default: tesseract } = await import('tesseract.js')
  const calls: string[] = []
  let mode = ''
  const worker = {
    setParameters: vi.fn(async (p: { tessedit_pageseg_mode: string }) => {
      mode = p.tessedit_pageseg_mode
      calls.push(`mode ${mode}`)
    }),
    recognize: vi.fn(async (image: Blob) => {
      const asked = mode
      await new Promise((resolve) => setTimeout(resolve, 1))
      calls.push(`read ${await image.text()} in ${asked} still ${mode}`)
      return { data: { text: 'TEMPRA', confidence: 90, blocks: null } }
    }),
    terminate: vi.fn().mockResolvedValue(undefined),
  }
  vi.mocked(tesseract.createWorker).mockResolvedValue(worker as never)
  return { worker, calls, createWorker: vi.mocked(tesseract.createWorker) }
}

afterEach(() => vi.resetAllMocks())

describe('openReader', () => {
  it('opens one Spanish worker with the fixed paths and reads with blocks', async () => {
    const { worker, createWorker } = await fakeWorker()
    const reader = openReader(() => undefined)
    const image = new Blob(['a'])
    expect(await reader.recognize(image, PAGE_MODE.sparseText)).toEqual({ text: 'TEMPRA', confidence: 90, blocks: null })
    await reader.recognize(image, PAGE_MODE.singleLine)
    expect(createWorker).toHaveBeenCalledTimes(1)
    expect(createWorker).toHaveBeenCalledWith('spa', 1, expect.objectContaining({ workerPath: OCR_WORKER_PATH, corePath: OCR_CORE_PATH, langPath: OCR_LANG_PATH }))
    expect(worker.recognize).toHaveBeenCalledWith(image, {}, { blocks: true })
  })

  it('does not mix the mode of one reading with another', async () => {
    const { calls } = await fakeWorker()
    const reader = openReader(() => undefined)
    await Promise.all([reader.recognize(new Blob(['a']), PAGE_MODE.sparseText), reader.recognize(new Blob(['b']), PAGE_MODE.singleLine)])
    expect(calls).toEqual(['mode 11', 'read a in 11 still 11', 'mode 7', 'read b in 7 still 7'])
  })

  it('reports the progress of the recognition only', async () => {
    const { createWorker } = await fakeWorker()
    const progress = vi.fn()
    await openReader(progress).recognize(new Blob(['a']), PAGE_MODE.sparseText)
    const logger = createWorker.mock.calls[0][2]!.logger!
    logger({ status: 'loading language traineddata', progress: 0.9 } as never)
    logger({ status: 'recognizing text', progress: 0.4 } as never)
    expect(progress.mock.calls).toEqual([[0.4]])
  })

  it('tries to open the worker again after a failure, and goes on reading', async () => {
    const { createWorker } = await fakeWorker()
    createWorker.mockRejectedValueOnce(new Error('offline'))
    const reader = openReader(() => undefined)
    await expect(reader.recognize(new Blob(['a']), PAGE_MODE.sparseText)).rejects.toThrow('offline')
    expect((await reader.recognize(new Blob(['a']), PAGE_MODE.sparseText)).text).toBe('TEMPRA')
  })

  it('close ends the worker, and the readings that were waiting end too', async () => {
    const { worker } = await fakeWorker()
    worker.recognize.mockReturnValue(new Promise(() => undefined) as never)
    const reader = openReader(() => undefined)
    const stuck = reader.recognize(new Blob(['a']), PAGE_MODE.sparseText)
    const waiting = reader.recognize(new Blob(['b']), PAGE_MODE.singleLine)
    const ended = Promise.all([expect(stuck).rejects.toThrow('closed'), expect(waiting).rejects.toThrow('closed')])
    await vi.waitFor(() => expect(worker.recognize).toHaveBeenCalled())
    reader.close()
    await ended
    await vi.waitFor(() => expect(worker.terminate).toHaveBeenCalled())
    await expect(reader.recognize(new Blob(['c']), PAGE_MODE.sparseText)).rejects.toThrow('closed')
    expect(worker.setParameters).toHaveBeenCalledTimes(1)
  })

  it('close without any reading, or with a failing worker, does nothing bad', async () => {
    const { createWorker } = await fakeWorker()
    openReader(() => undefined).close()
    expect(createWorker).not.toHaveBeenCalled()
    createWorker.mockRejectedValue(new Error('offline'))
    const reader = openReader(() => undefined)
    await expect(reader.recognize(new Blob(['a']), PAGE_MODE.sparseText)).rejects.toThrow()
    reader.close()
  })
})
