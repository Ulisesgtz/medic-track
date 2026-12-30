import { describe, expect, it } from 'vitest'
import { toPhotoPoint, toScreenBox } from './boxReader/geometry'
import type { DetectedWord } from './boxReader/types'
import { FIT, panBy, pinch, reveal, viewOf, wordAt, zoneFrom, zoomAt } from './photoView'

const photo = { width: 1000, height: 2000 }
const stage = { width: 400, height: 400 }
const middle = { x: 200, y: 200 }
const word = (id: number, left: number, top: number, width = 100, height = 50): DetectedWord => ({ id, text: `w${id}`, confidence: 90, line: 0, box: { left, top, width, height } })

describe('screen and photo', () => {
  it('shows the whole photo centered and converts both ways', () => {
    const view = viewOf(photo, stage, FIT)
    expect(view).toEqual({ scale: 0.2, left: 100, top: 0 })
    expect(toPhotoPoint(view, { x: 100, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(toPhotoPoint(view, { x: 200, y: 100 })).toEqual({ x: 500, y: 500 })
    expect(toScreenBox(view, { left: 500, top: 500, width: 100, height: 50 })).toEqual({ left: 200, top: 100, width: 20, height: 10 })
  })

  it('a photo wider than the stage fits by its width', () => {
    expect(viewOf({ width: 2000, height: 1000 }, stage, FIT)).toEqual({ scale: 0.2, left: 0, top: 100 })
  })

  it('a stage with no size yet shows nothing and converts without dividing by zero', () => {
    const view = viewOf(photo, { width: 0, height: 0 }, FIT)
    expect(view.scale).toBe(0)
    expect(toPhotoPoint(view, middle)).toEqual({ x: 0, y: 0 })
  })
})

describe('zoom and move', () => {
  it('zooms keeping the point under the finger, between the whole photo and six times', () => {
    const camera = zoomAt(photo, stage, FIT, 2, middle)
    expect(camera.zoom).toBe(2)
    expect(toPhotoPoint(viewOf(photo, stage, camera), middle)).toEqual({ x: 500, y: 1000 })
    expect(zoomAt(photo, stage, camera, 100, middle).zoom).toBe(6)
    expect(zoomAt(photo, stage, camera, 0.01, middle).zoom).toBe(1)
    expect(viewOf(photo, stage, zoomAt(photo, stage, camera, 0.5, middle))).toEqual(viewOf(photo, stage, FIT))
  })

  it('moves the photo without leaving a gap, and not at all while it fits', () => {
    expect(viewOf(photo, stage, panBy(photo, stage, FIT, 50, 50))).toEqual(viewOf(photo, stage, FIT))
    const zoomed = zoomAt(photo, stage, FIT, 6, middle)
    const moved = viewOf(photo, stage, panBy(photo, stage, zoomed, 30, -40))
    expect(moved.left).toBeCloseTo(viewOf(photo, stage, zoomed).left + 30)
    expect(moved.top).toBeCloseTo(viewOf(photo, stage, zoomed).top - 40)
    const far = viewOf(photo, stage, panBy(photo, stage, zoomed, 9999, 9999))
    expect([far.left, far.top]).toEqual([0, 0])
    // Going back after hitting the edge moves at once.
    const back = viewOf(photo, stage, panBy(photo, stage, panBy(photo, stage, zoomed, 9999, 0), -10, 0))
    expect(back.left).toBeCloseTo(-10)
  })

  it('two fingers zoom by how much they part and move with their middle', () => {
    const camera = pinch(photo, stage, FIT, [{ x: 150, y: 200 }, { x: 250, y: 200 }], [{ x: 50, y: 150 }, { x: 250, y: 150 }])
    expect(camera.zoom).toBe(2)
    expect(toPhotoPoint(viewOf(photo, stage, camera), { x: 200, y: 150 }).y).toBeCloseTo(1000)
    expect(pinch(photo, stage, camera, [middle, middle], [middle, middle]).zoom).toBe(2)
  })

  it('what was between the two fingers stays between them, across and down', () => {
    const camera = zoomAt(photo, stage, FIT, 3, middle)
    const held = toPhotoPoint(viewOf(photo, stage, camera), { x: 150, y: 160 })
    const after = pinch(photo, stage, camera, [{ x: 100, y: 100 }, { x: 200, y: 220 }], [{ x: 130, y: 80 }, { x: 250, y: 224 }])
    expect(after.zoom).toBeCloseTo(3.6)
    const now = toPhotoPoint(viewOf(photo, stage, after), { x: 190, y: 152 })
    expect(now.x).toBeCloseTo(held.x)
    expect(now.y).toBeCloseTo(held.y)
  })

  it('a box that touches the edges of the stage is in sight', () => {
    expect(reveal(photo, stage, FIT, { left: 0, top: 0, ...photo })).toBe(FIT)
    const wide = { width: 2000, height: 1000 }
    expect(reveal(wide, stage, FIT, { left: 0, top: 0, ...wide })).toBe(FIT)
  })

  it('brings a word that is out of sight to the middle, and leaves a visible one alone', () => {
    const zoomed = zoomAt(photo, stage, FIT, 6, middle)
    expect(reveal(photo, stage, zoomed, { left: 480, top: 980, width: 40, height: 40 })).toBe(zoomed)
    const shown = viewOf(photo, stage, reveal(photo, stage, zoomed, { left: 100, top: 100, width: 40, height: 40 }))
    const box = toScreenBox(shown, { left: 100, top: 100, width: 40, height: 40 })
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
  })
})

describe('what a finger points at', () => {
  const view = viewOf(photo, stage, FIT) // 0.2, photo from x = 100

  it('takes the word under the finger or the closest one within 22 px of screen, and nothing in a gap', () => {
    const words = [word(0, 0, 0), word(1, 500, 0)]
    expect(wordAt(words, view, { x: 105, y: 5 })?.id).toBe(0)
    expect(wordAt(words, view, { x: 105, y: 32 })?.id).toBe(0) // 22 px under it
    expect(wordAt(words, view, { x: 105, y: 33 })).toBeUndefined()
    expect(wordAt(words, view, { x: 195, y: 5 })?.id).toBe(1)
  })

  it('picks nothing while the photo is not on screen', () => {
    expect(wordAt([word(0, 0, 0)], viewOf(photo, { width: 0, height: 0 }, FIT), { x: 0, y: 0 })).toBeUndefined()
  })

  it('inside two boxes takes the smaller', () => {
    expect(wordAt([word(0, 0, 0, 400, 400), word(1, 0, 0, 50, 50)], view, { x: 102, y: 2 })?.id).toBe(1)
  })

  it('a drag is a zone of the photo; under 10 px on both sides it is a tap', () => {
    expect(zoneFrom(photo, view, { x: 200, y: 100 }, { x: 150, y: 160 })).toEqual({ left: 250, top: 500, width: 250, height: 300 })
    expect(zoneFrom(photo, view, { x: 200, y: 100 }, { x: 209, y: 109 })).toBeNull()
  })

  it('is at least a finger tall (44 px of screen) around the middle of the drag, as wide as drawn', () => {
    // A flat stroke at height 102: 44 px around it, 220 px of the photo at this scale.
    expect(zoneFrom(photo, view, { x: 200, y: 100 }, { x: 260, y: 104 })).toEqual({ left: 500, top: 400, width: 300, height: 220 })
    expect(zoneFrom(photo, view, { x: 200, y: 100 }, { x: 260, y: 100 })).toEqual({ left: 500, top: 390, width: 300, height: 220 })
    // Already taller: as drawn.
    expect(zoneFrom(photo, view, { x: 200, y: 100 }, { x: 260, y: 150 })).toEqual({ left: 500, top: 500, width: 300, height: 250 })
    // Against the edge it is cut to the photo.
    expect(zoneFrom(photo, view, { x: 200, y: 2 }, { x: 260, y: 2 })).toEqual({ left: 500, top: 0, width: 300, height: 120 })
    // Zoomed in twice the same finger covers half as much of the photo.
    const zoomed = viewOf(photo, stage, zoomAt(photo, stage, FIT, 2, middle))
    expect(zoneFrom(photo, zoomed, { x: 100, y: 200 }, { x: 300, y: 200 })).toMatchObject({ width: 500, height: 110 })
  })

  it('a zone stays inside the photo', () => {
    expect(zoneFrom(photo, view, { x: 0, y: -50 }, { x: 150, y: 50 })).toEqual({ left: 0, top: 0, width: 250, height: 250 })
    expect(zoneFrom(photo, view, { x: 10, y: 10 }, { x: 60, y: 60 })).toBeNull()
  })
})
