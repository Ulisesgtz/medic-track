import { describe, expect, it } from 'vitest'
import { readSelection } from './readSelection'
import { engine } from './reader.test-utils'
import { PAGE_MODE, type DetectedWord } from './types'

const photo = { image: new Blob(['photo']), width: 3000, height: 2000 }
const word = (id: number, line: number, left: number, text: string): DetectedWord => ({ id, line, text, confidence: 80, box: { left, top: line * 200, width: 200, height: 100 } })
const words = [word(0, 1, 100, 'Infantil'), word(1, 0, 400, 'Motr1n'), word(2, 0, 100, 'Jarabe'), word(3, 2, 0, 'no')]
const box = { left: 300, top: 300, width: 600, height: 150 }

describe('readSelection', () => {
  it('reads each chosen word with 25 % of air, and joins them in reading order', async () => {
    const d = engine({})
    d.recognize.mockImplementation(async (image: Blob) => ({ text: await image.text(), confidence: 90, blocks: null }))
    // The fake reading is the left side of each crop: 75 = 100 - 25 % of 100.
    expect(await readSelection(photo, words, { kind: 'words', ids: [0, 1, 2] }, 'name', d)).toEqual({ target: 'name', text: '75 375 75' })
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: { left: 375, top: 0, width: 250, height: 125 }, width: 160, height: 80, margin: 16, stretch: true })
  })

  it('keeps the detected text of a word whose new reading is empty or fails', async () => {
    const d = engine({})
    expect((await readSelection(photo, words, { kind: 'words', ids: [1, 0] }, 'name', d))?.text).toBe('Motr1n Infantil')
    d.recognize.mockRejectedValue(new Error('engine'))
    expect((await readSelection(photo, words, { kind: 'words', ids: [2] }, 'name', d))?.text).toBe('Jarabe')
  })

  it('turns a marked region into the asked datum, choosing among its readings', async () => {
    const d = engine({ [PAGE_MODE.singleLine]: ['CAD 03/27', 90] })
    expect(await readSelection(photo, words, { kind: 'region', box }, 'expires', d)).toEqual({ target: 'expires', text: 'CAD 03/27', expires: { year: 2027, month: 3, day: null } })
  })

  it('is null when nothing useful is read', async () => {
    expect(await readSelection(photo, words, { kind: 'region', box }, 'name', engine({}))).toBeNull()
    expect(await readSelection(photo, words, { kind: 'words', ids: [] }, 'name', engine({}))).toBeNull()
  })
})
