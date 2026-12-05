import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ImportNamesPage } from './ImportNamesPage'
import { account, caregiver, callsOf, renderAt, stubApi, stubWeb } from './doctors.test-utils'

const NAMES = [
  { name: 'Dr Pérez', count: 3, lastDate: '2026-10-12', consultationIds: ['c1', 'c2', 'c3'] },
  { name: 'Dr. Perez', count: 1, lastDate: '2026-03-02', consultationIds: ['c4'] },
]

function api(names: unknown, acc: unknown = account(), owner = 'a1', status = 200) {
  return stubApi({ 'GET /accounts/me': { body: acc }, [`GET /accounts/${owner}/doctors/unlinked-names`]: { status, body: status === 200 ? { names } : { error: 'x' } } })
}

function Probe() {
  const location = useLocation()
  return (
    <>
      <pre data-testid="state">{JSON.stringify(location.state)}</pre>
      <span data-testid="path">{location.pathname + location.search}</span>
    </>
  )
}

const open = () => renderAt('/doctores/desde-consultas', <ImportNamesPage />, '/doctores/desde-consultas')

describe('ImportNamesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists every name as written, «Dr Pérez» and «Dr. Perez» apart, with how many consultations and the last date', async () => {
    api(NAMES)
    open()
    expect(await screen.findByText('2 nombres')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Agregar desde tus consultas', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Nombres que ya escribieron en consultas anteriores.')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('PediTrack no junta nombres por su cuenta.')
    expect(screen.getByText('Dr Pérez')).toBeInTheDocument()
    expect(screen.getByText('Dr. Perez')).toBeInTheDocument()
    expect(screen.getByText('3 consultas · última el 12 oct 2026')).toBeInTheDocument()
    expect(screen.getByText('1 consulta · 2 mar 2026')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Agregar a / })).toHaveLength(2)
  })

  it('«Agregar» opens the form carrying the name, how many and their ids in the router state, never in the address', async () => {
    api(NAMES)
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/doctores/desde-consultas']}>
          <Routes>
            <Route path="/doctores/desde-consultas" element={<ImportNamesPage />} />
            <Route path="/doctores/nuevo" element={<Probe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Agregar a Dr Pérez al directorio' }))
    expect(JSON.parse((await screen.findByTestId('state')).textContent ?? '')).toEqual({ fromNames: { name: 'Dr Pérez', count: 3, consultationIds: ['c1', 'c2', 'c3'] } })
    expect(screen.getByTestId('path')).toHaveTextContent('/doctores/nuevo')
    expect(screen.getByTestId('path')).not.toHaveTextContent('Pérez')
  })

  it('has the web design with the same rows', async () => {
    stubWeb(true)
    api(NAMES)
    open()
    expect(await screen.findByText('2 nombres')).toBeInTheDocument()
    expect(screen.getByText('3 consultas · última el 12 oct 2026')).toBeInTheDocument()
  })

  it('says there is nothing to add, with a way back', async () => {
    api([])
    open()
    expect(await screen.findByText(/^No hay nombres por agregar/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Doctores' })).toHaveAttribute('href', '/doctores')
  })

  it('who can only see goes back to the list and asks nothing', async () => {
    const mock = api(NAMES, caregiver, 'owner')
    open()
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
    expect(callsOf(mock).some((c) => c.includes('unlinked-names'))).toBe(false)
  })

  it('offers to retry when the names fail to load', async () => {
    api([], account(), 'a1', 500)
    open()
    expect(await screen.findByText(/No pudimos cargar los nombres/)).toBeInTheDocument()
  })
})
