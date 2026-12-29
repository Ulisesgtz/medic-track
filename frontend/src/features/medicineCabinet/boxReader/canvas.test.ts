import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderCopy, sizeOf, toGray } from './canvas'

const pixels = (...rgb: [number, number, number][]) => new Uint8ClampedArray(rgb.flatMap(([r, g, b]) => [r, g, b, 255]))
const reds = (data: Uint8ClampedArray) => Array.from(data.filter((_, i) => i % 4 === 0))
const image = new Blob(['x'])

function stubBrowser({ context = true, blob = new Blob(['png']) as Blob | null, data = pixels([100, 100, 100], [200, 200, 200]) } = {}) {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 800, height: 600, close }))
  const ctx = { drawImage: vi.fn(), getImageData: vi.fn(() => ({ data })), putImageData: vi.fn(), fillRect: vi.fn(), fillStyle: '' }
  const canvas = { width: 0, height: 0, getContext: () => (context ? ctx : null), toBlob: (cb: (b: Blob | null) => void) => cb(blob) }
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
  return { canvas, ctx, close, blob }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('toGray', () => {
  it('turns colors into their brightness', () => {
    const data = pixels([255, 0, 0], [0, 255, 0], [0, 0, 255])
    toGray(data, false)
    expect(reds(data)).toEqual([76, 150, 29])
    expect(Array.from(data.slice(0, 4))).toEqual([76, 76, 76, 255])
  })

  it('stretches the contrast to the whole range', () => {
    const data = pixels([100, 100, 100], [150, 150, 150], [200, 200, 200])
    toGray(data, true)
    expect(reds(data)).toEqual([0, 128, 255])
  })

  it('leaves a flat image as it is', () => {
    const data = pixels([90, 90, 90], [90, 90, 90])
    toGray(data, true)
    expect(reds(data)).toEqual([90, 90])
  })
})

describe('sizeOf', () => {
  it('decodes the image and releases it', async () => {
    const { close } = stubBrowser()
    expect(await sizeOf(image)).toEqual({ width: 800, height: 600 })
    expect(close).toHaveBeenCalled()
  })

  it('is null when the browser cannot decode it', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('heic')))
    expect(await sizeOf(image)).toBeNull()
  })
})

describe('renderCopy', () => {
  const crop = { left: 10, top: 20, width: 100, height: 50 }

  it('draws the crop at the asked size inside a margin of the color of its corner', async () => {
    const { canvas, ctx, close, blob } = stubBrowser()
    expect(await renderCopy(image, { crop, width: 200, height: 100, margin: 16, stretch: true })).toBe(blob)
    expect([canvas.width, canvas.height]).toEqual([232, 132])
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 10, 20, 100, 50, 16, 16, 200, 100)
    expect(ctx.fillStyle).toBe('rgb(0, 0, 0)')
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 232, 132)
    expect(ctx.putImageData).toHaveBeenCalledWith(expect.anything(), 16, 16)
    expect(close).toHaveBeenCalled()
  })

  it.each([
    ['no canvas', { context: false }],
    ['no blob', { blob: null }],
  ])('fails when there is %s, releasing the bitmap', async (_name, broken) => {
    const { close } = stubBrowser(broken)
    await expect(renderCopy(image, { crop, width: 10, height: 10, margin: 0, stretch: false })).rejects.toThrow()
    expect(close).toHaveBeenCalled()
  })
})
