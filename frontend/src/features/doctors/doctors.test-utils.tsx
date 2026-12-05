import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { Doctor } from './types'

// Fixtures and a fetch router for the directory's tests (specs/099).

export const account = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  firstName: 'Ana',
  lastName: 'Morales',
  email: 'ana@example.com',
  countryCode: null,
  stateCode: null,
  plan: 'free',
  disclaimerAccepted: true,
  children: [{ id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14', height: null, weight: null }],
  ...over,
})

const member = (role: string, plan = 'paid') => account({ id: 'a2', family: { role, ownerAccountId: 'owner', ownerName: 'Ana', plan, readOnly: false } })
export const caregiver = member('caregiver')
export const tutor = member('tutor')
export const lapsedTutor = member('tutor', 'free')

export function doctor(over: Partial<Doctor> = {}): Doctor {
  return {
    id: 'd1',
    name: 'Dra. Laura Méndez',
    specialty: 'Pediatra',
    phones: [{ number: '33 1234 5678', label: 'Consultorio' }],
    place: 'Hospital Ángeles',
    address: null,
    mapsUrl: null,
    note: null,
    createdBy: 'Ana',
    createdAt: new Date(2026, 11, 4, 10).toISOString(),
    updatedBy: null,
    updatedAt: null,
    ...over,
  }
}

type Reply = { status?: number; body?: unknown }
type Handler = Reply | ((url: URL, init?: RequestInit) => Reply)

export function stubApi(routes: Record<string, Handler>) {
  const mock = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const key = `${init?.method ?? 'GET'} ${url.pathname}`
    const handler = routes[key]
    const reply = handler === undefined ? { status: 404, body: { error: 'not_stubbed', message: key } } : typeof handler === 'function' ? handler(url, init) : handler
    const status = reply.status ?? 200
    return { ok: status >= 200 && status < 300, status, json: async () => reply.body }
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const keyOf = (call: unknown[]) => {
  const [input, init] = call as [string, RequestInit | undefined]
  return `${init?.method ?? 'GET'} ${new URL(String(input), 'http://localhost').pathname}`
}

export const callsOf = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.map(keyOf)

export const bodyOf = (mock: ReturnType<typeof vi.fn>, key: string) => {
  const call = mock.mock.calls.find((c) => keyOf(c) === key) as [string, RequestInit] | undefined
  return call ? JSON.parse(String(call[1].body)) : undefined
}

export function stubWeb(on: boolean) {
  vi.stubGlobal('matchMedia', vi.fn().mockImplementation(() => ({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
}

export const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

export function renderAt(path: string | { pathname: string; state?: unknown }, element: ReactNode, routePath: string, queryClient = newClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="/doctores" element={<div>LISTA</div>} />
          <Route path="/doctores/nuevo" element={<div>NUEVO</div>} />
          <Route path="/doctores/:doctorId" element={<div>DETALLE</div>} />
          <Route path="/doctores/:doctorId/editar" element={<div>EDITAR</div>} />
          <Route path="/home" element={<div>HOME</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
