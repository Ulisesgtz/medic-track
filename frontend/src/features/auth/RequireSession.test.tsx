import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { RequireSession } from './RequireSession'

vi.mock('@clerk/react', () => ({
  useAuth: vi.fn(),
}))

function renderGuarded(loading?: ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/home']}>
      <Routes>
        <Route
          path="/home"
          element={
            <RequireSession loading={loading}>
              <p>Protected content</p>
            </RequireSession>
          }
        />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('RequireSession', () => {
  it('shows a loading state while Clerk has not resolved auth yet', () => {
    vi.mocked(useAuth).mockReturnValue({ isLoaded: false, isSignedIn: false } as unknown as ReturnType<typeof useAuth>)

    renderGuarded()

    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('draws the route’s own loading screen when it has one (specs/110)', () => {
    vi.mocked(useAuth).mockReturnValue({ isLoaded: false, isSignedIn: false } as unknown as ReturnType<typeof useAuth>)

    renderGuarded(<p>Shape of the page</p>)

    expect(screen.getByText('Shape of the page')).toBeInTheDocument()
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('redirects to /login when the visitor is not signed in', () => {
    vi.mocked(useAuth).mockReturnValue({ isLoaded: true, isSignedIn: false } as unknown as ReturnType<typeof useAuth>)

    renderGuarded()

    expect(screen.getByText('Login page')).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('renders the protected content once signed in', () => {
    vi.mocked(useAuth).mockReturnValue({ isLoaded: true, isSignedIn: true } as unknown as ReturnType<typeof useAuth>)

    renderGuarded()

    expect(screen.getByText('Protected content')).toBeInTheDocument()
  })
})
