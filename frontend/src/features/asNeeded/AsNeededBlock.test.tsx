import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AsNeededBlock } from './AsNeededBlock'
import type { AsNeededItem } from './types'

const item = (over: Partial<AsNeededItem> = {}): AsNeededItem => ({
  medicationId: 'm1', consultationId: 'c1', doctorName: 'Dra. Pérez', consultationDate: '2026-11-28', name: 'Motrin 5 ml',
  indication: 'en caso de fiebre', last: null, count: 0, ...over,
})

function stubItems(items: AsNeededItem[], status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => ({ items }) })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderBlock(subject: Parameters<typeof AsNeededBlock>[0]['subject'], variant: 'phone' | 'desktop' = 'phone', client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AsNeededBlock subject={subject} variant={variant} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('the «En caso de» block (specs/095, US3)', () => {
  it.each(['phone', 'desktop'] as const)('%s: a row per medication with its indication, the last one and where it comes from', async (variant) => {
    const now = new Date()
    const last = { id: 'g1', givenAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 3, 10).toISOString(), note: null, recordedByName: 'Luis', canEdit: false, mine: false, updatedAt: null }
    const fetchMock = stubItems([item({ last, count: 1 }), item({ medicationId: 'm2', consultationId: 'c2', name: 'Salbutamol', indication: 'si hay tos' })])

    renderBlock({ kind: 'child', childId: 'ch1' }, variant)

    const region = await screen.findByRole('region', { name: 'En caso de' })
    expect(within(region).getByText('Motrin 5 ml')).toBeInTheDocument()
    expect(within(region).getByText('en caso de fiebre')).toBeInTheDocument()
    expect(within(region).getByText('Última: hoy 03:10 · por Luis')).toBeInTheDocument()
    expect(within(region).getByText('Aún no hay tomas registradas.')).toBeInTheDocument()
    expect(within(region).getAllByRole('button', { name: /^Registrar toma/ })).toHaveLength(2)
    expect(within(region).getByRole('link', { name: 'Ver consulta de Motrin 5 ml' })).toHaveAttribute('href', '/consultations/c1')
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/children\/ch1\/as-needed$/)
  })

  it("asks a person's own medications by the account", async () => {
    const fetchMock = stubItems([item()])

    renderBlock({ kind: 'person', accountId: 'a1' })

    await screen.findByRole('region', { name: 'En caso de' })
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/accounts\/a1\/as-needed$/)
  })

  it('opens the registering dialog of that medication', async () => {
    const user = userEvent.setup()
    stubItems([item()])
    renderBlock({ kind: 'child', childId: 'ch1' })

    await user.click(await screen.findByRole('button', { name: /^Registrar toma/ }))

    expect(screen.getByRole('dialog', { name: 'Registrar toma' })).toBeInTheDocument()
  })

  it('closes the dialog when its medication leaves the list, and shows the fresh data while it is open', async () => {
    const user = userEvent.setup()
    const client = new QueryClient()
    stubItems([item(), item({ medicationId: 'm2', consultationId: 'c2', name: 'Salbutamol' })])
    renderBlock({ kind: 'child', childId: 'ch1' }, 'phone', client)
    await user.click(await screen.findByRole('button', { name: 'Registrar toma: Motrin 5 ml' }))
    expect(screen.getByRole('dialog', { name: 'Registrar toma' })).toBeInTheDocument()

    stubItems([item({ medicationId: 'm2', consultationId: 'c2', name: 'Salbutamol' })])
    await act(() => client.invalidateQueries({ queryKey: ['as-needed'] }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Registrar toma' })).not.toBeInTheDocument())
    expect(screen.getByText('Salbutamol')).toBeInTheDocument()
  })

  it('shows nothing with no medication', async () => {
    stubItems([])
    renderBlock({ kind: 'child', childId: 'ch1' })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'En caso de' })).not.toBeInTheDocument()
  })

  it('shows nothing when the answer fails', async () => {
    stubItems([], 500)
    renderBlock({ kind: 'child', childId: 'ch1' })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'En caso de' })).not.toBeInTheDocument()
  })
})
