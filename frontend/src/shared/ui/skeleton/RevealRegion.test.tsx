import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { RevealRegion, type RevealSlot } from './RevealRegion'
import { STALL_MS } from './revealState'
import { useReportSettled } from './useReportSettled'

const mounts: Record<string, number> = {}
function Section({ name, ready }: { name: string; ready: boolean }) {
  useReportSettled(ready)
  useEffect(() => {
    mounts[name] = (mounts[name] ?? 0) + 1
  }, [name])
  return <button type="button">{name}</button>
}

const slot = (id: string, ready: boolean, extra: Partial<RevealSlot> = {}): RevealSlot => ({
  id,
  track: 'main',
  skeleton: <span>shape of {id}</span>,
  content: <Section name={id} ready={ready} />,
  ...extra,
})

function Region({ slots }: { slots: RevealSlot[] }) {
  return (
    <RevealRegion label="Cargando la ficha" slots={slots}>
      {(tracks) => (
        <>
          <div data-testid="top">{tracks.top}</div>
          <div data-testid="main">{tracks.main}</div>
          <div data-testid="side">{tracks.side}</div>
          <div data-testid="bottom">{tracks.bottom}</div>
        </>
      )}
    </RevealRegion>
  )
}

const shape = (id: string) => screen.queryByText(`shape of ${id}`)
const button = (id: string) => screen.queryByRole('button', { name: id })
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms))

afterEach(() => {
  vi.useRealTimers()
  for (const key of Object.keys(mounts)) delete mounts[key]
})

describe('RevealRegion', () => {
  it('everything ready from the start: no shape is left, and each content is marked', () => {
    const { container } = render(<Region slots={[slot('a', true), slot('b', true)]} />)
    expect(shape('a')).toBeNull()
    expect(shape('b')).toBeNull()
    expect(container.querySelector('[data-reveal="content"][data-slot="b"]')).toContainElement(button('b'))
    expect(button('a')!.parentElement).toHaveClass('contents')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('all sections are mounted at once; the ones waiting are hidden and their shape is drawn', () => {
    const { container } = render(<Region slots={[slot('a', false), slot('b', true)]} />)
    expect(mounts).toEqual({ a: 1, b: 1 })
    expect(button('a')).toBeNull()
    expect(button('b')).toBeNull()
    expect(container.querySelectorAll('[data-reveal="skeleton"]')).toHaveLength(2)
    expect(container.querySelector('[data-reveal="skeleton"][data-slot="b"]')).toContainElement(shape('b'))
    expect(container.querySelector('[data-reveal="content"]')).toBeNull()
  })

  it('showing does not remount nor move the focus, and what is shown is not hidden again', () => {
    const { rerender } = render(<Region slots={[slot('a', true), slot('b', false)]} />)
    button('a')!.focus()
    const node = button('a')

    rerender(<Region slots={[slot('a', true), slot('b', true)]} />)
    expect(button('b')).not.toBeNull()
    expect(button('a')).toBe(node)
    expect(document.activeElement).toBe(node)
    expect(mounts).toEqual({ a: 1, b: 1 })

    // A refetch leaves the section not ready: it stays on screen.
    rerender(<Region slots={[slot('a', false), slot('b', false)]} />)
    expect(button('a')).not.toBeNull()
    expect(button('b')).not.toBeNull()
  })

  it('a page that already knows says it with `settled`, and places each column', () => {
    render(
      <Region
        slots={[
          slot('t', false, { track: 'top', settled: true, content: <p>top content</p> }),
          slot('s', false, { track: 'side', settled: true, content: null }),
          slot('m', false, { settled: false }),
          slot('end', true, { track: 'bottom' }),
        ]}
      />,
    )
    expect(screen.getByTestId('top')).toHaveTextContent('top content')
    expect(screen.getByTestId('side').textContent).toBe('')
    expect(screen.getByTestId('main')).toContainElement(shape('m'))
    expect(screen.getByTestId('bottom')).toContainElement(shape('end'))
  })

  it(`${STALL_MS} ms without an answer shows what is ready; each answer starts the clock again`, () => {
    vi.useFakeTimers()
    const view = (b: boolean) => <Region slots={[slot('a', false), slot('b', b), slot('c', false), slot('d', true)]} />
    const { rerender } = render(view(false))
    tick(STALL_MS - 1)
    rerender(view(true))
    tick(STALL_MS - 1)
    expect(button('b')).toBeNull()

    tick(1)
    expect(button('b')).not.toBeNull()
    expect(button('d')).not.toBeNull()
    expect(button('a')).toBeNull()
    expect(shape('a')).not.toBeNull()
  })

  it('the clock stops when all answered and is cleared on unmount', () => {
    vi.useFakeTimers()
    const { rerender, unmount } = render(<Region slots={[slot('a', false)]} />)
    expect(vi.getTimerCount()).toBe(1)
    rerender(<Region slots={[slot('a', true)]} />)
    expect(vi.getTimerCount()).toBe(0)
    unmount()

    const other = render(<Region slots={[slot('a', false)]} />)
    other.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('draws `holdingSkeleton` while a section holds back the rest, and its usual shape once the clock runs out', () => {
    vi.useFakeTimers()
    render(<Region slots={[slot('a', false, { holdsBelow: true, holdingSkeleton: <span>tall a</span> }), slot('b', true)]} />)
    expect(screen.getByText('tall a')).toBeInTheDocument()
    expect(shape('a')).toBeNull()
    expect(shape('b')).toBeNull()
    expect(button('b')).toBeNull()

    tick(STALL_MS)
    expect(screen.queryByText('tall a')).toBeNull()
    expect(shape('a')).not.toBeNull()
    expect(button('b')).not.toBeNull()
  })

  it('`waitOnly`: no clock, for a screen where nothing is going to answer', () => {
    vi.useFakeTimers()
    render(
      <RevealRegion label="Cargando" slots={[slot('a', false), slot('o', false, { optional: true })]} waitOnly>
        {(tracks) => tracks.main}
      </RevealRegion>,
    )
    expect(vi.getTimerCount()).toBe(0)
    tick(STALL_MS * 2)
    expect(shape('o')).toBeNull()
  })

  it('one announcement, outside the busy area, emptied when done (R7)', () => {
    function Page() {
      const [ready, setReady] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setReady(true)}>
            answer
          </button>
          <Region slots={[slot('a', ready), slot('b', ready)]} />
        </>
      )
    }
    const { container } = render(<Page />)
    const status = screen.getAllByRole('status')
    expect(status).toHaveLength(1)
    expect(status[0]).toHaveTextContent('Cargando la ficha')
    expect(status[0]).toHaveClass('sr-only')
    const busy = container.querySelector('[aria-busy="true"]')!
    expect(busy).toContainElement(shape('a'))
    expect(busy).not.toContainElement(status[0])

    act(() => screen.getByRole('button', { name: 'answer' }).click())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('outside a region, reporting does nothing', () => {
    render(<Section name="alone" ready />)
    expect(button('alone')).not.toBeNull()
  })
})
