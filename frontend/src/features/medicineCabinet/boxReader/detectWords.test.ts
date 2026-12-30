import { describe, expect, it, vi } from 'vitest'
import { detectWords } from './detectWords'
import { PAGE_MODE } from './types'

const word = (text: string, confidence: number, x0: number, y0: number, x1 = x0 + 100, y1 = y0 + 40) => ({ text, confidence, bbox: { x0, y0, x1, y1 } })
const blocksOf = (...words: ReturnType<typeof word>[]) => [{ paragraphs: [{ lines: words.map((w) => ({ words: [w] })) }] }]
const photo = { image: new Blob(['photo']), width: 3000, height: 2000 }

function deps(blocks: ReturnType<typeof blocksOf> | null, confidence = 80) {
  const copy = new Blob(['copy'])
  return {
    copy,
    render: vi.fn().mockResolvedValue(copy),
    recognize: vi.fn().mockResolvedValue({ text: '', confidence, blocks }),
  }
}

describe('detectWords', () => {
  it('reads a gray copy of 1200 px as scattered text', async () => {
    const d = deps(null)
    await detectWords(photo, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, { crop: { left: 0, top: 0, width: 3000, height: 2000 }, width: 1200, height: 800, margin: 0, stretch: false })
    expect(d.recognize).toHaveBeenCalledWith(d.copy, PAGE_MODE.sparseText)
    expect(PAGE_MODE.sparseText).toBe('11')
  })

  it('does not enlarge a small photo', async () => {
    const d = deps(null)
    await detectWords({ ...photo, width: 600, height: 900 }, d)
    expect(d.render).toHaveBeenCalledWith(photo.image, expect.objectContaining({ width: 600, height: 900 }))
  })

  it('gives the positions on the photo, with their line', async () => {
    const d = deps(blocksOf(word('Paracetamol', 91, 100, 300), word(' TEMPRA ', 95, 120, 40), word('160', 88, 400, 302)), 73)
    const found = await detectWords(photo, d)
    expect(found.confidence).toBe(73)
    expect(found.words).toEqual([
      { id: 0, text: 'Paracetamol', confidence: 91, line: 1, box: { left: 250, top: 750, width: 250, height: 100 } },
      { id: 1, text: 'TEMPRA', confidence: 95, line: 0, box: { left: 300, top: 100, width: 250, height: 100 } },
      { id: 2, text: '160', confidence: 88, line: 1, box: { left: 1000, top: 755, width: 250, height: 100 } },
    ])
  })

  it('keeps only words with a number or at least 2 letters («2» g/100 ml can be tapped), and confidence 40 or more', async () => {
    const d = deps(blocksOf(word('a', 99, 0, 0), word('«®»', 99, 0, 100), word('mg', 40, 0, 200), word('gel', 39, 0, 300), word('5%', 90, 0, 400), word('B12', 90, 0, 500), word('2', 90, 0, 600), word('7', 39, 0, 700)))
    const { words } = await detectWords(photo, d)
    expect(words.map((w) => w.text)).toEqual(['mg', '5%', 'B12', '2'])
  })
})
