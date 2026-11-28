import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConsultationDetailPage } from './ConsultationDetailPage'
import { account } from '../medicineCabinet/cabinet.test-utils'
import { entry, list } from '../illnessLog/illnessLog.test-utils'

// specs/082 (T016): «Anotado en la bitácora» shows only when the family linked entries to this consultation.

const detail = {
  id: 'c1',
  childId: 'child-1',
  doctorName: 'Dra. Pérez',
  consultDate: '2026-12-02',
  photoBase64: '',
  notes: '',
  symptoms: [],
  medications: [],
}

function stub(entries: unknown) {
  const fetchMock = vi.fn().mockImplementation(async (input: string) => {
    const url = String(input)
    if (url.includes('/illness-log')) return { ok: true, status: 200, json: async () => entries }
    if (url.includes('/accounts/me')) return { ok: true, status: 200, json: async () => account() }
    if (url.includes('/appointment')) return { ok: true, status: 200, json: async () => ({ appointment: null, paidPlan: true }) }
    if (url.includes('/overview')) return { ok: true, status: 200, json: async () => ({ childId: 'child-1', doses: [], activeTreatment: null }) }
    return { ok: true, status: 200, json: async () => detail }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/consultations/c1']}>
        <Routes>
          <Route path="/consultations/:consultationId" element={<ConsultationDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ConsultationDetailPage — the illness log', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows what was linked to the consultation', async () => {
    const mock = stub(list([entry({ note: 'antes de la cita' })]))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Anotado en la bitácora' })).toBeInTheDocument()
    expect(screen.getByText('antes de la cita')).toBeInTheDocument()
    expect(mock.mock.calls.some((c) => String(c[0]).includes('/children/child-1/illness-log?consultationId=c1'))).toBe(true)
  })

  it('shows nothing when none is linked', async () => {
    const mock = stub(list([]))
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Dra. Pérez' })).toBeInTheDocument()
    await waitFor(() => expect(mock.mock.calls.some((c) => String(c[0]).includes('/illness-log'))).toBe(true))
    expect(screen.queryByText('Anotado en la bitácora')).not.toBeInTheDocument()
  })
})
