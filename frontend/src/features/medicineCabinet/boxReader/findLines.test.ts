import { describe, expect, it } from 'vitest'
import { findLines, type GrayMap } from './findLines'
import type { Box } from './types'

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height })

/** A small gray picture: a background with rectangles of ink on it. */
function picture(inks: Box[], { paper = 230, ink = 20 } = {}): GrayMap {
  const width = 100
  const height = 60
  const gray = new Uint8Array(width * height).fill(paper)
  for (const r of inks) for (let y = r.top; y < r.top + r.height; y++) gray.fill(ink, y * width + r.left, y * width + r.left + r.width)
  return { gray, width, height }
}

/** Three letters in a row. */
const word = (top: number, height = 20) => [20, 30, 40].map((left) => box(left, top, 6, height))
const zone = box(10, 8, 80, 40)

describe('findLines', () => {
  it('gives the box of the letters of a word', () => {
    expect(findLines(picture(word(15)), zone)).toEqual({ lines: [box(20, 15, 26, 20)], rest: [] })
  })

  it('completes a letter the zone cuts, when its center is inside', () => {
    const { lines } = findLines(picture([...word(15), box(84, 15, 8, 20)]), box(10, 8, 80, 40))
    expect(lines).toEqual([box(20, 15, 72, 20)])
  })

  it('leaves out, to be erased, the small print next to it and what is outside the zone', () => {
    const small = [box(20, 40, 6, 7), box(30, 40, 6, 7)]
    const outside = box(94, 15, 4, 20)
    const found = findLines(picture([...word(12), ...small, outside]), box(10, 8, 80, 40))
    expect(found.lines).toEqual([box(20, 12, 26, 20)])
    expect(found.rest).toEqual([outside, ...small])
  })

  it('gives two lines of big letters, from the top', () => {
    const { lines } = findLines(picture([...word(32, 14), ...word(10, 16)]), zone)
    expect(lines).toEqual([box(20, 10, 26, 16), box(20, 32, 26, 14)])
  })

  it('reads light letters on a dark background', () => {
    expect(findLines(picture(word(15), { paper: 30, ink: 240 }), zone).lines).toEqual([box(20, 15, 26, 20)])
  })

  it.each([230, 0])('finds no line in a flat image of gray %d', (paper) => {
    expect(findLines(picture([], { paper }), zone)).toEqual({ lines: [], rest: [] })
  })

  it('ignores specks, without even erasing them', () => {
    expect(findLines(picture([box(20, 15, 3, 3)]), zone)).toEqual({ lines: [], rest: [] })
  })

  it('does not take letters much smaller than the zone', () => {
    expect(findLines(picture([box(20, 15, 6, 5)]), zone).lines).toEqual([])
  })

  it('discards a big piece stuck to the edge of the picture, keeping a cut letter that touches it', () => {
    const frame = box(0, 0, 5, 60)
    const whole = box(0, 0, 100, 60)
    const found = findLines(picture([frame, ...word(15), box(70, 0, 6, 30)]), whole)
    expect(found.rest).toEqual([frame])
    expect(found.lines).toEqual([box(20, 0, 56, 35)])
    expect(findLines(picture([box(0, 0, 70, 12), ...word(20)]), whole).lines).toEqual([box(20, 20, 26, 20)])
  })
})
