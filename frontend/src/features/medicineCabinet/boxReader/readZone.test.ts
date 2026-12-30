import { describe, expect, it, vi } from 'vitest'
import { readZone } from './readZone'
import { engine } from './reader.test-utils'
import type { Box, Size } from './types'

const photo = { image: new Blob(['photo']), width: 1000, height: 1000 }
/** The zone the parent marked; with 35 % of its height around, the picture analysed is 270 x 170 px at 320 px tall. */
const zone: Box = { left: 100, top: 100, width: 200, height: 100 }

/** A canvas that sees these rectangles of ink (in pixels of the analysed picture) on white. */
function seeing(...inks: Box[]) {
  const d = engine({})
  d.grays.mockImplementation(async (_image, _crop, size: Size) => {
    const gray = new Uint8Array(size.width * size.height).fill(230)
    for (const r of inks) for (let y = r.top; y < r.top + r.height; y++) gray.fill(20, y * size.width + r.left, y * size.width + r.left + r.width)
    return gray
  })
  let calls = 0
  d.recognize.mockImplementation(async () => {
    calls++
    return [
      { text: 'PLAIN', confidence: 90, blocks: null },
      { text: 'LARGE', confidence: 80, blocks: null },
      { text: 'UP', confidence: 70, blocks: null },
      { text: 'DOWN', confidence: 65, blocks: null },
    ][calls - 1]
  })
  return d
}

const line = (top: number): Box => ({ left: 120, top, width: 40, height: 60 })

describe('readZone', () => {
  it('reads the zone at 64 px, at 96 px, and adjusted to its lines', async () => {
    const d = seeing(line(90), line(180))
    expect(await readZone(photo, zone, d)).toEqual([
      { text: 'PLAIN', confidence: 90 },
      { text: 'LARGE', confidence: 80 },
      { text: 'UP DOWN', confidence: 65 },
    ])
    expect(d.grays).toHaveBeenCalledWith(photo.image, { left: 65, top: 65, width: 270, height: 170 }, { width: 508, height: 320 })
    const plans = d.render.mock.calls.map((c) => c[1])
    expect(plans.slice(0, 2)).toEqual([
      { crop: zone, width: 192, height: 96, margin: 16, stretch: true },
      { crop: zone, width: 288, height: 144, margin: 16, stretch: true },
    ])
    // Each line with 25 % of its height around, its letters 64 px tall.
    const scale = 320 / 170
    const top = 65 + 90 / scale - (0.25 * 60) / scale
    expect(plans[2].crop.top).toBeCloseTo(top)
    expect(plans[2].height).toBe(96)
    expect(plans[2].erase).toEqual([])
    expect(plans).toHaveLength(4)
  })

  it('erases what is not part of the lines', async () => {
    const d = seeing(line(90), { left: 300, top: 250, width: 10, height: 10 })
    await readZone(photo, zone, d)
    const [speck] = d.render.mock.calls[2][1].erase!
    expect(speck.left).toBeCloseTo(65 + 300 / (320 / 170))
    expect(speck.width).toBeCloseTo(10 / (320 / 170))
  })

  it('reads at most four lines', async () => {
    const d = seeing(...[70, 106, 142, 178, 214].map((top) => ({ left: 120, top, width: 40, height: 30 })))
    d.recognize.mockResolvedValue({ text: 'x', confidence: 90, blocks: null })
    expect((await readZone(photo, zone, d))[2]?.text).toBe('x x x x')
  })

  it('gives only the two plain readings when no line is found', async () => {
    const d = seeing()
    expect((await readZone(photo, zone, d))[2]).toBeNull()
    expect(d.recognize).toHaveBeenCalledTimes(2)
  })

  it('goes on with the two plain readings when adjusting fails', async () => {
    const d = seeing(line(90))
    d.grays.mockRejectedValue(new Error('canvas'))
    expect((await readZone(photo, zone, d)).map((r) => r?.text)).toEqual(['PLAIN', 'LARGE', undefined])
  })

  it('analyses a very wide zone at most 2000 px wide', async () => {
    const d = seeing()
    await readZone(photo, { left: 0, top: 500, width: 1000, height: 20 }, d)
    expect(d.grays).toHaveBeenCalledWith(photo.image, expect.anything(), { width: 2000, height: 68 })
  })

  it('keeps the zone inside the photo, and reads nothing when it is outside', async () => {
    const d = seeing()
    await readZone(photo, { left: -50, top: 0, width: 200, height: 150 }, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, expect.objectContaining({ crop: { left: 0, top: 0, width: 150, height: 150 } }))
    const render = vi.mocked(d.render)
    render.mockClear()
    expect(await readZone(photo, { left: 4000, top: 0, width: 10, height: 10 }, d)).toEqual([])
    expect(render).not.toHaveBeenCalled()
  })
})
