import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_OCR_SIDE, uprightForOcr } from './uprightPhoto'

const original = new File([new Uint8Array(50)], 'receta.jpg', { type: 'image/jpeg' })

function stubBrowser({ width, height, blob, context = true }: { width: number; height: number; blob: Blob | null; context?: boolean }) {
  const close = vi.fn()
  const createImageBitmap = vi.fn().mockResolvedValue({ width, height, close })
  vi.stubGlobal('createImageBitmap', createImageBitmap)
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (context ? { drawImage: vi.fn() } : null),
    toBlob: (cb: (b: Blob | null) => void) => cb(blob),
  }
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
  return { canvas, close, createImageBitmap }
}

describe('uprightForOcr', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('draws the photo upright, scaled so its longest side is the maximum', async () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' })
    const { canvas, close, createImageBitmap } = stubBrowser({ width: 6000, height: 4000, blob })

    expect(await uprightForOcr(original)).toBe(blob)
    expect(createImageBitmap).toHaveBeenCalledWith(original, { imageOrientation: 'from-image' })
    expect(canvas.width).toBe(MAX_OCR_SIDE)
    expect(canvas.height).toBe(2000)
    expect(close).toHaveBeenCalled()
  })

  it('never enlarges a small photo', async () => {
    const { canvas } = stubBrowser({ width: 800, height: 600, blob: new Blob(['x']) })
    await uprightForOcr(original)
    expect(canvas.width).toBe(800)
    expect(canvas.height).toBe(600)
  })

  it('returns the original when the canvas gives nothing or has no context', async () => {
    stubBrowser({ width: 800, height: 600, blob: null })
    expect(await uprightForOcr(original)).toBe(original)
    stubBrowser({ width: 800, height: 600, blob: new Blob(['x']), context: false })
    expect(await uprightForOcr(original)).toBe(original)
  })

  it('returns the original when the browser cannot decode it or has no createImageBitmap', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('cannot decode')))
    expect(await uprightForOcr(original)).toBe(original)
    vi.stubGlobal('createImageBitmap', undefined)
    expect(await uprightForOcr(original)).toBe(original)
  })
})
