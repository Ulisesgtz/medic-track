import { describe, it, expect } from 'vitest'
import { clampBox, numberLines, orderForReading, padBox, scaleBox } from './geometry'
import type { DetectedWord } from './types'

const word = (id: number, line: number, left: number): DetectedWord => ({ id, line, text: `w${id}`, confidence: 90, box: { left, top: line * 100, width: 50, height: 40 } })

describe('scaleBox', () => {
  it('moves a box from the small copy to the photo', () => {
    expect(scaleBox({ left: 10, top: 20, width: 100, height: 50 }, { width: 1200, height: 800 }, { width: 3000, height: 2000 })).toEqual({ left: 25, top: 50, width: 250, height: 125 })
  })
})

describe('clampBox', () => {
  const photo = { width: 1000, height: 500 }

  it('keeps a box that is inside', () => {
    expect(clampBox({ left: 1, top: 2, width: 3, height: 4 }, photo)).toEqual({ left: 1, top: 2, width: 3, height: 4 })
  })

  it('cuts what goes out on any side', () => {
    expect(clampBox({ left: -10, top: -20, width: 100, height: 100 }, photo)).toEqual({ left: 0, top: 0, width: 90, height: 80 })
    expect(clampBox({ left: 950, top: 480, width: 100, height: 100 }, photo)).toEqual({ left: 950, top: 480, width: 50, height: 20 })
  })

  it('never gives a negative size, even for a box entirely outside', () => {
    expect(clampBox({ left: 2000, top: -300, width: 100, height: 100 }, photo)).toEqual({ left: 1000, top: 0, width: 0, height: 0 })
  })
})

describe('padBox', () => {
  it('adds a share of the box height on every side', () => {
    expect(padBox({ left: 100, top: 100, width: 200, height: 40 }, 0.25, { width: 1000, height: 1000 })).toEqual({ left: 90, top: 90, width: 220, height: 60 })
  })

  it('does not leave the photo', () => {
    expect(padBox({ left: 0, top: 0, width: 200, height: 40 }, 0.25, { width: 205, height: 45 })).toEqual({ left: 0, top: 0, width: 205, height: 45 })
  })
})

describe('numberLines', () => {
  it('gives the same line to boxes at the same height, numbered from the top', () => {
    const boxes = [
      { left: 500, top: 310, width: 80, height: 60 },
      { left: 10, top: 20, width: 80, height: 100 },
      { left: 10, top: 300, width: 80, height: 60 },
      { left: 200, top: 40, width: 80, height: 60 },
    ]
    expect(numberLines(boxes)).toEqual([1, 0, 1, 0])
  })

  it('separates two rows of small print that are close', () => {
    expect(numberLines([{ left: 0, top: 0, width: 10, height: 20 }, { left: 0, top: 22, width: 10, height: 20 }])).toEqual([0, 1])
  })
})

describe('orderForReading', () => {
  it('goes line by line and left to right, without changing the input', () => {
    const words = [word(1, 1, 300), word(2, 0, 200), word(3, 1, 10), word(4, 0, 5)]
    expect(orderForReading(words).map((w) => w.id)).toEqual([4, 2, 3, 1])
    expect(words.map((w) => w.id)).toEqual([1, 2, 3, 4])
  })
})
