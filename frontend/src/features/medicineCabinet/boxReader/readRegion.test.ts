import { describe, expect, it } from 'vitest'
import { readRegion } from './readRegion'
import { engine } from './reader.test-utils'
import { PAGE_MODE } from './types'

const photo = { image: new Blob(['photo']), width: 3000, height: 2000 }
const box = { left: 300, top: 300, width: 600, height: 150 }

describe('readRegion', () => {
  it('prepares the crop with the letters about 64 px tall, stretched and with a 16 px margin, and reads one line', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: [' TEMPRA \n', 90] })
    expect(await readRegion(photo, box, 100, d)).toEqual({ text: 'TEMPRA', confidence: 90 })
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: box, width: 384, height: 96, margin: 16, stretch: true })
    expect(d.recognize.mock.calls.map((c) => c[1])).toEqual([PAGE_MODE.singleLine])
    expect([PAGE_MODE.singleLine, PAGE_MODE.singleWord, PAGE_MODE.singleBlock]).toEqual(['7', '8', '6'])
  })

  it('takes another letter size and boxes to erase', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['x', 90] })
    const erase = [{ left: 0, top: 0, width: 5, height: 5 }]
    await readRegion(photo, box, 100, d, { letter: 96, erase })
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: box, width: 576, height: 144, margin: 16, stretch: true, erase })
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

  it('is empty when nothing is read', async () => {
    expect((await readRegion(photo, box, 100, engine({}))).text).toBe('')
  })
})
