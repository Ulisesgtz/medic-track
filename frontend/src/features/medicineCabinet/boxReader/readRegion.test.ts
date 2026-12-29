import { describe, expect, it, vi } from 'vitest'
import { readRegion, readSelection } from './readRegion'
import { PAGE_MODE, type CopyPlan, type DetectedWord, type PageMode } from './types'

const photo = { image: new Blob(['photo']), width: 3000, height: 2000 }
const box = { left: 300, top: 300, width: 600, height: 150 }

/** An engine that answers each mode with what the test gives it. */
function engine(answers: Partial<Record<PageMode, [string, number]>>) {
  return {
    render: vi.fn(async (_image: Blob, plan: CopyPlan) => new Blob([`${plan.crop.left}`])),
    recognize: vi.fn(async (_image: Blob, mode: PageMode) => {
      const [text, confidence] = answers[mode] ?? ['', 0]
      return { text, confidence, blocks: null }
    }),
  }
}

describe('readRegion', () => {
  it('prepares the crop with the letters about 64 px tall, stretched and with a 16 px margin, and reads one line', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: [' TEMPRA \n', 90] })
    expect(await readRegion(photo, box, 100, d)).toEqual({ text: 'TEMPRA', confidence: 90 })
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: box, width: 384, height: 96, margin: 16, stretch: true })
    expect(d.recognize.mock.calls.map((c) => c[1])).toEqual([PAGE_MODE.singleLine])
    expect([PAGE_MODE.singleLine, PAGE_MODE.singleWord, PAGE_MODE.singleBlock]).toEqual(['7', '8', '6'])
  })

  it('also enlarges small print', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['mg', 90] })
    await readRegion(photo, { left: 0, top: 0, width: 100, height: 40 }, 32, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, expect.objectContaining({ width: 200, height: 80 }))
  })

  it('never makes a copy longer than 3000 px, nor thinner than 1', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['x', 90] })
    await readRegion(photo, { left: 0, top: 0, width: 3000, height: 1 }, 1, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, expect.objectContaining({ width: 3000, height: 1 }))
  })

  it.each([
    ['empty', ['', 95] as [string, number]],
    ['unsure', ['TEMPR4', 59] as [string, number]],
  ])('tries a word and a block when the line comes out %s, and keeps the surest', async (_name, line) => {
    const d = engine({ [PAGE_MODE.singleLine]: line, [PAGE_MODE.singleWord]: ['TEMPRA', 88], [PAGE_MODE.singleBlock]: ['TEMPPA', 70] })
    expect(await readRegion(photo, box, 100, d)).toEqual({ text: 'TEMPRA', confidence: 88 })
    expect(d.recognize.mock.calls.map((c) => c[1])).toEqual(['7', '8', '6'])
  })

  it('never prefers an empty reading to one with text', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['500', 20], [PAGE_MODE.singleWord]: ['', 95] })
    expect((await readRegion(photo, box, 100, d)).text).toBe('500')
  })

  it('takes a reading of only symbols as empty', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['.', 95], [PAGE_MODE.singleWord]: ['500', 30] })
    expect((await readRegion(photo, box, 100, d)).text).toBe('500')
  })

  it('is empty when nothing is read', async () => {
    expect((await readRegion(photo, box, 100, engine({}))).text).toBe('')
  })
})

describe('readSelection', () => {
  const word = (id: number, line: number, left: number, text: string): DetectedWord => ({ id, line, text, confidence: 80, box: { left, top: line * 200, width: 200, height: 100 } })
  const words = [word(0, 1, 100, 'Infantil'), word(1, 0, 400, 'Motr1n'), word(2, 0, 100, 'Jarabe'), word(3, 2, 0, 'no')]

  it('reads each chosen word with 25 % of air, and joins them in reading order', async () => {
    const d = engine({})
    d.recognize.mockImplementation(async (image: Blob) => ({ text: await image.text(), confidence: 90, blocks: null }))
    // The fake reading is the left side of each crop: 75 = 100 - 25 % of 100.
    expect(await readSelection(photo, words, { kind: 'words', ids: [0, 1, 2] }, d)).toBe('75 375 75')
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: { left: 375, top: 0, width: 250, height: 125 }, width: 160, height: 80, margin: 16, stretch: true })
  })

  it('keeps the detected text of a word whose new reading is empty or fails', async () => {
    const d = engine({})
    expect(await readSelection(photo, words, { kind: 'words', ids: [1, 0] }, d)).toBe('Motr1n Infantil')
    const dot = engine({ [PAGE_MODE.singleLine]: ['.', 95] })
    expect(await readSelection(photo, words, { kind: 'words', ids: [2] }, dot)).toBe('Jarabe')
    d.recognize.mockRejectedValue(new Error('engine'))
    expect(await readSelection(photo, words, { kind: 'words', ids: [2] }, d)).toBe('Jarabe')
  })

  it('reads a marked region as it is, taking it as a word with 25 % of air', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['500 mg', 90] })
    expect(await readSelection(photo, words, { kind: 'region', box }, d)).toBe('500 mg')
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: box, width: 384, height: 96, margin: 16, stretch: true })
  })

  it('keeps a region inside the photo, and reads nothing when it is outside', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['500 mg', 90] })
    await readSelection(photo, words, { kind: 'region', box: { left: -50, top: 0, width: 200, height: 150 } }, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, expect.objectContaining({ crop: { left: 0, top: 0, width: 150, height: 150 } }))
    d.render.mockClear()
    expect(await readSelection(photo, words, { kind: 'region', box: { left: 4000, top: 0, width: 10, height: 10 } }, d)).toBe('')
    expect(d.render).not.toHaveBeenCalled()
  })
})
