import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { ChildDetailLoading } from './ChildDetailLoading'

// specs/110 (T025, the child's detail): what `/children/:id` draws while the session is still being confirmed.

vi.mock('@clerk/react', () => ({ useAuth: vi.fn() }))

function show(web: boolean) {
  vi.mocked(useAuth).mockReturnValue({ isLoaded: false, isSignedIn: false, getToken: async () => null } as unknown as ReturnType<typeof useAuth>)
  vi.stubGlobal('matchMedia', () => ({ matches: web, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/children/k']}>
        <ChildDetailLoading />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...view, fetchMock }
}

const shapes = (c: HTMLElement) => [...c.querySelectorAll('[data-reveal="skeleton"]')].map((e) => e.getAttribute('data-slot'))
const sections = ['consultas', 'suplementos', 'actividades', 'bitacora', 'documentos', 'cartilla', 'crecimiento', 'ficha']

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ChildDetailLoading', () => {
  it.each([
    // On the phone only «Hoy», tall: nothing is drawn below until it arrives.
    [false, ['hoy']],
    [true, ['hoy', 'indice', ...sections, 'cita', 'mas']],
  ])('the header and the shapes of the page, announced once and without asking for anything (web: %s)', (web, order) => {
    vi.useFakeTimers()
    const { container, fetchMock } = show(web)

    expect(screen.getByRole('link', { name: '← Inicio' })).toHaveAttribute('href', '/home')
    const notices = screen.getAllByRole('status').filter((e) => /Cargando/.test(e.textContent ?? ''))
    expect(notices.map((e) => e.textContent)).toEqual(['Cargando la ficha'])
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
    expect(shapes(container)).toEqual(order)
    expect(container.querySelectorAll('aside[aria-hidden="true"]')).toHaveLength(web ? 1 : 0)

    // Nothing is going to answer here: no shape appears later.
    act(() => vi.advanceTimersByTime(10_000))
    expect(shapes(container)).toEqual(order)
    // Only the app’s version check (specs/017): nothing of the API, there is no session to ask with.
    for (const [url] of fetchMock.mock.calls) expect(String(url)).toMatch(/^\/version\.json/)
  })
})
