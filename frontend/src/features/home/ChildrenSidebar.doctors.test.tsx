import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ChildrenSidebar } from './ChildrenSidebar'

// specs/099, mock G: «Doctores» in the sidebar's Familia group, marked on its pages, never for a Child-role member.

const account = (family?: unknown) => ({
  id: 'a1', firstName: 'Ana', lastName: 'Gómez', email: 'ana@example.com', countryCode: null, stateCode: null, plan: 'paid',
  children: [{ id: 'k1', firstName: 'Luis', lastName: 'Gómez', birthDate: '2021-05-10', height: null, weight: null }],
  ...(family ? { family } : {}),
})

function renderAt(path: string, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <ChildrenSidebar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('ChildrenSidebar — Doctores', () => {
  it('has a «Doctores» entry that goes to the directory', async () => {
    renderAt('/home', account())
    expect(await screen.findByRole('link', { name: 'Doctores' })).toHaveAttribute('href', '/doctores')
    expect(screen.getByRole('link', { name: 'Doctores' })).not.toHaveAttribute('aria-current')
  })

  it.each(['/doctores', '/doctores/d1', '/doctores/nuevo', '/doctores/desde-consultas'])('is marked on %s', async (path) => {
    renderAt(path, account())
    expect(await screen.findByRole('link', { name: 'Doctores' })).toHaveAttribute('aria-current', 'page')
  })

  it('a Caregiver has it', async () => {
    renderAt('/home', account({ role: 'caregiver', ownerAccountId: 'o', ownerName: 'Rosa', plan: 'paid', readOnly: false }))
    expect(await screen.findByRole('link', { name: 'Doctores' })).toBeInTheDocument()
  })

  it('a Child-role member does not', async () => {
    renderAt('/home', account({ role: 'child', ownerAccountId: 'o', ownerName: 'Rosa', plan: 'paid', readOnly: false }))
    // «Personal» is drawn only once the account has loaded: wait for it before saying the entry is missing.
    await screen.findByRole('navigation', { name: 'Personal' })
    expect(screen.queryByRole('link', { name: 'Doctores' })).not.toBeInTheDocument()
  })
})
