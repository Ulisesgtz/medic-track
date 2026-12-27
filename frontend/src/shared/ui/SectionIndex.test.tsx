import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SectionIndex } from './SectionIndex'

const sections = [
  { id: 'consultas', label: 'Consultas' },
  { id: 'cartilla', label: 'Cartilla' },
]

function page(variant: 'phone' | 'desktop' = 'phone') {
  return render(
    <>
      <SectionIndex sections={sections} variant={variant} />
      <section id="consultas">Consultas</section>
      <section id="cartilla">Cartilla</section>
    </>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('SectionIndex', () => {
  it('one pill per section given, pointing to it; on the phone it sticks to the top', () => {
    page()
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    expect(nav).toHaveClass('sticky', 'top-0')
    expect(screen.getByRole('link', { name: 'Cartilla' })).toHaveAttribute('href', '#cartilla')
    expect(screen.getByRole('link', { name: 'Consultas' })).toHaveAttribute('aria-current', 'true')
  })

  it('a pill scrolls to its section (no motion when asked) and becomes the current one', async () => {
    const user = userEvent.setup()
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    page('desktop')
    await user.click(screen.getByRole('link', { name: 'Cartilla' }))
    expect(scroll).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
    expect(screen.getByRole('link', { name: 'Cartilla' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('navigation')).not.toHaveClass('sticky')
  })

  it('follows the section on screen', () => {
    let callback: IntersectionObserverCallback = () => {}
    const observe = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observe
        disconnect = vi.fn()
        constructor(cb: IntersectionObserverCallback) {
          callback = cb
        }
      },
    )
    page()
    expect(observe).toHaveBeenCalledTimes(2)
    act(() =>
      callback(
        [{ isIntersecting: true, target: document.getElementById('cartilla')!, boundingClientRect: { top: 10 } } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    )
    expect(screen.getByRole('link', { name: 'Cartilla' })).toHaveAttribute('aria-current', 'true')
  })

  it('no index for a single section', () => {
    render(<SectionIndex sections={[sections[0]]} variant="phone" />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

// specs/110 (R8): a pill tapped while its section is still a skeleton.
describe('SectionIndex while loading', () => {
  function loading() {
    const scroll = vi.fn(function (this: Element) {
      return this.id || this.getAttribute('data-slot')
    })
    Element.prototype.scrollIntoView = scroll as unknown as Element['scrollIntoView']
    const view = render(
      <>
        <SectionIndex sections={sections} variant="phone" />
        <div data-slot="cartilla">shape</div>
        <div hidden>
          <section id="consultas">Consultas</section>
          <section id="cartilla">Cartilla</section>
        </div>
      </>,
    )
    const reveal = () => view.container.querySelector('div[hidden]')!.removeAttribute('hidden')
    const tap = () => userEvent.click(screen.getByRole('link', { name: 'Cartilla' }))
    return { scroll, reveal, tap }
  }
  const scrolledTo = (scroll: ReturnType<typeof loading>['scroll']) => scroll.mock.results.map((r) => r.value)

  it('goes to its shape, and to the section once when it appears', async () => {
    const { scroll, reveal, tap } = loading()
    await tap()
    expect(scrolledTo(scroll)).toEqual(['cartilla'])
    await act(async () => reveal())
    expect(scrolledTo(scroll)).toEqual(['cartilla', 'cartilla'])
    expect(scroll.mock.contexts[1]).toBe(document.getElementById('cartilla'))
    await act(async () => document.body.append(document.createElement('div')))
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it.each(['wheel', 'touchmove', 'keydown'])('leaves the screen alone if the person moved it first (%s)', async (type) => {
    const { scroll, reveal, tap } = loading()
    await tap()
    act(() => {
      window.dispatchEvent(new Event(type))
    })
    await act(async () => reveal())
    expect(scroll).toHaveBeenCalledTimes(1)
  })
})
