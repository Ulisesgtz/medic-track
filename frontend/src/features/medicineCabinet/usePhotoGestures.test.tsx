import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, act } from '@testing-library/react'
import type { DetectedWord } from './boxReader/types'
import { usePhotoGestures } from './usePhotoGestures'

const photo = { url: 'blob:1', width: 800, height: 800 }
const words: DetectedWord[] = [{ id: 7, text: 'TEMPRA', confidence: 90, line: 0, box: { left: 80, top: 80, width: 160, height: 80 } }]
const onWord = vi.fn()
const onZone = vi.fn()

function Stage({ moving = false, url = photo.url }: { moving?: boolean; url?: string }) {
  const { stageRef, handlers, view, draft, zoomIn, zoomOut, reveal } = usePhotoGestures({ photo: { ...photo, url }, words, moving, onWord, onZone })
  return (
    <div data-testid="stage" ref={stageRef} {...handlers}>
      <output data-testid="view">{`${view.scale.toFixed(2)} ${Math.round(view.left)} ${Math.round(view.top)}`}</output>
      <output data-testid="draft">{draft ? `${Math.round(draft.width)}x${Math.round(draft.height)}` : 'none'}</output>
      <button type="button" onClick={zoomIn}>in</button>
      <button type="button" onClick={zoomOut}>out</button>
      <button type="button" onClick={() => reveal({ left: 0, top: 0, width: 20, height: 20 })}>reveal</button>
    </div>
  )
}

// The stage is 400 × 400 at (10, 20): the photo shows at half size.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, width: 400, height: 400 } as DOMRect)
})
afterEach(() => vi.restoreAllMocks())
afterEach(() => vi.clearAllMocks())

const stage = () => screen.getByTestId('stage')
const view = () => screen.getByTestId('view').textContent
const at = (x: number, y: number, pointerId = 1) => ({ pointerId, clientX: 10 + x, clientY: 20 + y, button: 0 })
const down = (x: number, y: number, id?: number) => fireEvent.pointerDown(stage(), at(x, y, id))
const move = (x: number, y: number, id?: number) => fireEvent.pointerMove(stage(), at(x, y, id))
const up = (x: number, y: number, id?: number) => fireEvent.pointerUp(stage(), at(x, y, id))

describe('usePhotoGestures', () => {
  it('a tap picks the word; a tap in a gap does nothing', () => {
    render(<Stage />)
    expect(view()).toBe('0.50 0 0')
    down(60, 60)
    move(64, 62)
    up(64, 62)
    expect(onWord).toHaveBeenCalledWith(7)
    down(300, 300)
    up(300, 300)
    expect(onWord).toHaveBeenCalledTimes(1)
    expect(onZone).not.toHaveBeenCalled()
  })

  it('a drag over 10 px marks a zone, drawn while it grows', () => {
    render(<Stage />)
    down(200, 200)
    move(260, 240)
    // At least 44 px of screen tall, also while it is being drawn.
    expect(screen.getByTestId('draft')).toHaveTextContent('120x88')
    up(260, 240)
    expect(screen.getByTestId('draft')).toHaveTextContent('none')
    expect(onZone).toHaveBeenCalledWith({ left: 400, top: 396, width: 120, height: 88 })
    expect(onWord).not.toHaveBeenCalled()
  })

  it('a drag that ends under 10 px on both sides counts as a tap', () => {
    render(<Stage />)
    down(60, 60)
    move(100, 100)
    up(65, 65)
    expect(onZone).not.toHaveBeenCalled()
    expect(onWord).toHaveBeenCalledWith(7)
  })

  it('two fingers zoom and move without marking, also after one lifts', () => {
    render(<Stage />)
    down(150, 200, 1)
    move(100, 200, 1) // already drawing
    down(250, 200, 2)
    expect(screen.getByTestId('draft')).toHaveTextContent('none')
    move(400, 200, 2)
    expect(view()?.startsWith('1.00')).toBe(true)
    up(400, 200, 2)
    move(10, 10, 1)
    up(10, 10, 1)
    expect(onZone).not.toHaveBeenCalled()
    expect(onWord).not.toHaveBeenCalled()
  })

  it('with «Mover la foto» a drag moves it instead of marking; a tap still picks', () => {
    render(<Stage moving />)
    fireEvent.click(screen.getByText('in'))
    expect(view()).toBe('0.75 -100 -100')
    down(200, 200)
    move(230, 220)
    move(240, 230)
    up(240, 230)
    expect(view()).toBe('0.75 -60 -70')
    expect(onZone).not.toHaveBeenCalled()
    down(40, 40)
    up(40, 40)
    expect(onWord).toHaveBeenCalledWith(7)
    fireEvent.click(screen.getByText('out'))
    expect(view()).toBe('0.50 0 0')
  })

  it.each([
    ['trembles', 43, 42],
    ['slides exactly 10 px', 50, 40],
  ])('with «Mover la foto» a finger that %s does not move it, and still picks', (_name, x, y) => {
    render(<Stage moving />)
    fireEvent.click(screen.getByText('in'))
    down(40, 40)
    move(x, y)
    expect(view()).toBe('0.75 -100 -100')
    up(x, y)
    expect(onWord).toHaveBeenCalledWith(7)
  })

  it('a cancelled pointer leaves nothing behind', () => {
    render(<Stage />)
    down(200, 200)
    move(260, 260)
    fireEvent.pointerCancel(stage(), at(260, 260))
    expect(screen.getByTestId('draft')).toHaveTextContent('none')
    up(260, 260)
    expect(onZone).not.toHaveBeenCalled()
    down(60, 60)
    up(60, 60)
    expect(onWord).toHaveBeenCalledWith(7)
  })

  it('ignores the other mouse buttons and pointers it did not see go down', () => {
    render(<Stage />)
    fireEvent.pointerDown(stage(), { ...at(60, 60), button: 2 })
    up(60, 60)
    move(300, 300, 9)
    expect(onWord).not.toHaveBeenCalled()
  })

  it('another photo starts whole again; reveal brings a corner into sight', () => {
    const { rerender } = render(<Stage />)
    fireEvent.click(screen.getByText('in'))
    fireEvent.click(screen.getByText('in'))
    fireEvent.click(screen.getByText('reveal'))
    expect(view()).toBe('1.13 0 0')
    rerender(<Stage url="blob:2" />)
    expect(view()).toBe('0.50 0 0')
  })

  it('follows the stage when its size changes', () => {
    let notify = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    const { unmount } = render(<Stage />)
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({ left: 0, top: 0, width: 200, height: 200 } as DOMRect)
    act(() => notify())
    expect(view()).toBe('0.25 0 0')
    unmount()
    expect(disconnect).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
