import { describe, it, expect, vi, afterEach } from 'vitest'
import { bestRotation, needsRotationProbe, rotatedCopy, type ProbeWorker } from './orientation'

const image = new Blob(['x'])

function stubCanvas(options: { context?: boolean; blob?: Blob | null; decode?: boolean } = {}) {
  const context = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }
  const canvas = { width: 0, height: 0, getContext: () => (options.context === false ? null : context), toBlob: (cb: (b: Blob | null) => void) => cb(options.blob === undefined ? new Blob(['r']) : options.blob) }
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as never)
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', options.decode === false ? vi.fn().mockRejectedValue(new Error('no decoder')) : vi.fn().mockResolvedValue({ width: 4000, height: 2000, close }))
  return { canvas, context, close }
}

describe('orientation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('judges only a real low number', () => {
    expect(needsRotationProbe(59)).toBe(true)
    expect(needsRotationProbe(60)).toBe(false)
    expect(needsRotationProbe(undefined)).toBe(false)
  })

  it('turns a quarter and swaps the canvas sides, scaled to the long side', async () => {
    const { canvas, context, close } = stubCanvas()
    expect(await rotatedCopy(image, 90, 1000)).toBeInstanceOf(Blob)
    expect([canvas.width, canvas.height]).toEqual([500, 1000])
    expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), -500, -250, 1000, 500)
    expect(close).toHaveBeenCalled()
  })

  it('keeps the sides for a half turn', async () => {
    const { canvas } = stubCanvas()
    await rotatedCopy(image, 180, 1000)
    expect([canvas.width, canvas.height]).toEqual([1000, 500])
  })

  it('never throws: no decoder, no context, no blob all give null', async () => {
    stubCanvas({ decode: false })
    expect(await rotatedCopy(image, 90, 1000)).toBeNull()
    stubCanvas({ context: false })
    expect(await rotatedCopy(image, 90, 1000)).toBeNull()
    stubCanvas({ blob: null })
    expect(await rotatedCopy(image, 90, 1000)).toBeNull()
  })

  describe('bestRotation', () => {
    const worker = (scores: Record<number, number | Error>): ProbeWorker & { terminate: ReturnType<typeof vi.fn> } => ({
      score: async (copy: Blob) => {
        const value = scores[Number(await copy.text())]
        if (value instanceof Error) throw value
        return value
      },
      terminate: vi.fn().mockResolvedValue(undefined),
    })
    const rotate = async (_i: Blob, degrees: number) => new Blob([String(degrees)])

    it('returns the best of the three when it reaches the threshold, and closes the worker', async () => {
      const w = worker({ 90: 40, 270: 66, 180: 61 })
      const best = await bestRotation(image, { rotate: rotate as never, openWorker: async () => w, stillCurrent: () => true })
      expect(best).toEqual({ degrees: 270, confidence: 66 })
      expect(w.terminate).toHaveBeenCalled()
    })

    it('returns null when none reaches the threshold or a probe fails', async () => {
      const w = worker({ 90: 40, 270: new Error('boom'), 180: 59 })
      expect(await bestRotation(image, { rotate: rotate as never, openWorker: async () => w, stillCurrent: () => true })).toBeNull()
    })

    it('skips a rotation whose copy could not be made and ignores a non-number score', async () => {
      const w = worker({ 270: Number.NaN, 180: 70 })
      const best = await bestRotation(image, { rotate: (async (_i: Blob, d: number) => (d === 90 ? null : new Blob([String(d)]))) as never, openWorker: async () => w, stillCurrent: () => true })
      expect(best).toEqual({ degrees: 180, confidence: 70 })
      const odd = worker({ 90: undefined as never })
      expect(await bestRotation(image, { rotate: rotate as never, openWorker: async () => odd, stillCurrent: () => true })).toBeNull()
    })

    it('stops when superseded, and tolerates a worker that cannot start or close', async () => {
      const w = worker({ 90: 99 })
      expect(await bestRotation(image, { rotate: rotate as never, openWorker: async () => w, stillCurrent: () => false })).toBeNull()
      expect(await bestRotation(image, { rotate: rotate as never, openWorker: async () => { throw new Error('no') }, stillCurrent: () => true })).toBeNull()
      const stuck = worker({ 90: 80 })
      stuck.terminate.mockRejectedValue(new Error('stuck'))
      expect((await bestRotation(image, { rotate: rotate as never, openWorker: async () => stuck, stillCurrent: () => true }))?.degrees).toBe(90)
    })
  })
})
