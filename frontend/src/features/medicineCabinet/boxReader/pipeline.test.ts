import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectPhoto, loadPhoto, turnPhoto } from './pipeline'
import * as canvas from './canvas'
import * as orientation from '../../consultations/orientation'
import * as upright from '../../consultations/uprightPhoto'
import { PAGE_MODE, type Recognition } from './types'

vi.mock('./canvas', () => ({ sizeOf: vi.fn(), renderCopy: vi.fn() }))

const file = new File(['x'], 'caja.jpg')
const straight = new Blob(['straight'])
const turned = new Blob(['turned'])
const photo = { image: straight, width: 1200, height: 800 }
const blocks = (text: string) => [{ paragraphs: [{ lines: [{ words: [{ text, confidence: 90, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } }] }] }] }]

/** An engine that reads each image with the confidence and word the test gives its content. */
const engine = (answers: Record<string, number>) => ({
  recognize: vi.fn(async (image: Blob): Promise<Recognition> => {
    const name = await image.text()
    return { text: name, confidence: answers[name] ?? 0, blocks: blocks(name) }
  }),
})

function setup() {
  vi.mocked(canvas.renderCopy).mockImplementation(async (image) => image)
  vi.mocked(canvas.sizeOf).mockResolvedValue({ width: 800, height: 1200 })
  return vi.spyOn(orientation, 'rotatedCopy').mockResolvedValue(turned)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('loadPhoto and turnPhoto', () => {
  it('loads the upright copy with its size', async () => {
    setup()
    vi.spyOn(upright, 'uprightForOcr').mockResolvedValue(straight)
    expect(await loadPhoto(file)).toEqual({ image: straight, width: 800, height: 1200 })
  })

  it('is null for a photo the browser cannot show', async () => {
    setup()
    vi.spyOn(upright, 'uprightForOcr').mockResolvedValue(file)
    vi.mocked(canvas.sizeOf).mockResolvedValue(null)
    expect(await loadPhoto(file)).toBeNull()
  })

  it('turns the photo at its full size', async () => {
    const rotate = setup()
    expect(await turnPhoto(photo, 90)).toEqual({ image: turned, width: 800, height: 1200 })
    expect(rotate).toHaveBeenCalledWith(straight, 90, upright.MAX_OCR_SIDE)
  })

  it('is null when the photo cannot be turned', async () => {
    const rotate = setup()
    rotate.mockResolvedValue(null)
    expect(await turnPhoto(photo, 90)).toBeNull()
  })
})

describe('detectPhoto', () => {
  const stillCurrent = () => true

  it('keeps a photo that reads well, without trying to turn it', async () => {
    const rotate = setup()
    const found = await detectPhoto(photo, engine({ straight: 60 }), { probe: true, stillCurrent })
    expect(found.photo).toBe(photo)
    expect(found.words.map((w) => w.text)).toEqual(['straight'])
    expect(rotate).not.toHaveBeenCalled()
  })

  it('turns a photo that reads badly to the orientation that reads well', async () => {
    setup()
    const reader = engine({ straight: 30, turned: 85 })
    const found = await detectPhoto(photo, reader, { probe: true, stillCurrent })
    expect(found.photo.image).toBe(turned)
    expect(found.words.map((w) => w.text)).toEqual(['turned'])
    expect(reader.recognize.mock.calls.every((c) => (c as unknown[])[1] === PAGE_MODE.sparseText)).toBe(true)
  })

  it.each([
    ['no orientation reads better', { straight: 30, turned: 40 }, true],
    ['it was turned by hand', { straight: 30, turned: 85 }, false],
  ])('keeps the first reading when %s', async (_name, answers, probe) => {
    setup()
    expect((await detectPhoto(photo, engine(answers), { probe, stillCurrent })).photo).toBe(photo)
  })

  it('stops after the first reading once the photo is no longer wanted', async () => {
    const rotate = setup()
    await detectPhoto(photo, engine({ straight: 10 }), { probe: true, stillCurrent: () => false })
    expect(rotate).not.toHaveBeenCalled()
  })

  it('keeps the first reading when turning or reading the turned photo fails', async () => {
    const rotate = setup()
    const reader = engine({ straight: 30, turned: 85 })
    // Three probes go well; the full-size turn fails.
    rotate.mockResolvedValueOnce(turned).mockResolvedValueOnce(turned).mockResolvedValueOnce(turned).mockResolvedValueOnce(null)
    expect((await detectPhoto(photo, reader, { probe: true, stillCurrent })).photo).toBe(photo)
    vi.mocked(canvas.sizeOf).mockRejectedValue(new Error('decode'))
    expect((await detectPhoto(photo, reader, { probe: true, stillCurrent })).photo).toBe(photo)
  })
})
