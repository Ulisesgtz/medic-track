import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MedicationCard } from '../consultations/MedicationCard'
import type { Medication } from '../consultations/types'

function asNeeded(over: Partial<Medication> = {}): Medication {
  return {
    id: 'm1', name: 'Motrin 5 ml', kind: 'as_needed', indication: 'en caso de fiebre', frequencyHours: null, durationDays: null,
    startTime: null, endedAt: null, doses: [], extendableDoses: 0, extensions: [],
    asNeeded: { count: 0, last: null, doses: [] }, ...over,
  }
}

function renderCard(medication: Medication, extra: { recordOnly?: boolean; variant?: 'phone' | 'desktop' } = {}) {
  const queryClient = new QueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MedicationCard consultationId="c1" medication={medication} number={0} variant={extra.variant ?? 'phone'} day={null} today="2026-12-03" recordOnly={extra.recordOnly} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('the card of a medication «en caso de» (specs/095)', () => {
  it.each(['phone', 'desktop'] as const)('%s: name, badge and the indication as it was written, and no schedule', (variant) => {
    renderCard(asNeeded(), { variant })

    expect(screen.getByRole('heading', { name: 'Motrin 5 ml' })).toBeInTheDocument()
    expect(screen.getByText('En caso de')).toBeInTheDocument()
    expect(screen.getByText('en caso de fiebre')).toBeInTheDocument()
    expect(screen.getByText('Aún no hay tomas registradas.')).toBeInTheDocument()
    expect(screen.queryByText(/c\/|primera toma|Finalizar|Recorrer/i)).not.toBeInTheDocument()
  })

  it('says the last registered dose and how many there are', () => {
    const last = { id: 'g1', givenAt: new Date(2020, 0, 1, 3, 10).toISOString(), note: null, recordedByName: 'Luis', canEdit: true, updatedAt: null }
    renderCard(asNeeded({ asNeeded: { count: 3, last, doses: [last] } }))

    expect(screen.getByText(/Última: 1 ene 03:10 · por Luis · Tomas registradas \(3\)/)).toBeInTheDocument()
  })

  it('a «solo registro» consultation shows only the name, the badge and the indication', () => {
    renderCard(asNeeded(), { recordOnly: true })

    expect(screen.getByText('en caso de fiebre')).toBeInTheDocument()
    expect(screen.queryByText('Aún no hay tomas registradas.')).not.toBeInTheDocument()
  })

  it('a medication with a schedule still gets its own card', () => {
    renderCard({ ...asNeeded(), kind: 'scheduled', indication: null, frequencyHours: 8, durationDays: 7, startTime: '08:00' })

    expect(screen.getByText('c/8 h · 7 días · primera toma 08:00')).toBeInTheDocument()
    expect(screen.queryByText('En caso de')).not.toBeInTheDocument()
  })
})
