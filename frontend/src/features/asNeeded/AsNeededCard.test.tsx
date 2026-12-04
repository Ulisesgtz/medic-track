import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MedicationCard } from '../consultations/MedicationCard'
import type { Medication } from '../consultations/types'
import type { GivenDose } from './types'

function asNeeded(over: Partial<Medication> = {}): Medication {
  return {
    id: 'm1', name: 'Motrin 5 ml', kind: 'as_needed', indication: 'en caso de fiebre', frequencyHours: null, durationDays: null,
    startTime: null, endedAt: null, doses: [], extendableDoses: 0, extensions: [],
    asNeeded: { count: 0, last: null, doses: [] }, ...over,
  }
}

const given = (id: string, at: Date, over: Partial<GivenDose> = {}): GivenDose => ({
  id, givenAt: at.toISOString(), note: null, recordedByName: 'Luis', canEdit: false, mine: false, updatedAt: null, ...over,
})

const withDoses = (doses: GivenDose[], over: Partial<Medication> = {}) => asNeeded({ asNeeded: { count: doses.length, last: doses[0] ?? null, doses }, ...over })

function renderCard(medication: Medication, extra: { recordOnly?: boolean; variant?: 'phone' | 'desktop'; canManage?: boolean } = {}) {
  const queryClient = new QueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MedicationCard consultationId="c1" medication={medication} number={0} variant={extra.variant ?? 'phone'} day={null} today="2026-12-03" recordOnly={extra.recordOnly} canManage={extra.canManage} />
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
    expect(screen.getByRole('button', { name: 'Registrar toma' })).toBeInTheDocument()
    expect(screen.queryByText(/c\/|primera toma|Finalizar|Recorrer/i)).not.toBeInTheDocument()
  })

  it.each(['phone', 'desktop'] as const)('%s: the last registered dose and the list by day with who registered each', (variant) => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 3, 10)
    const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 22, 40)
    renderCard(withDoses([given('g1', today, { note: 'medio sobre' }), given('g2', before, { recordedByName: 'Ana' })]), { variant })

    expect(screen.getByText(/^Última: hoy 03:10 · por Luis$/)).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Tomas registradas (2)' })
    expect(within(list).getByRole('group', { name: 'Hoy' })).toBeInTheDocument()
    expect(within(list).getByRole('group', { name: 'Ayer' })).toBeInTheDocument()
    expect(within(list).getByText('medio sobre')).toBeInTheDocument()
    expect(within(list).getByText(/por Ana/)).toBeInTheDocument()
  })

  it('«Corregir» is offered only where the server says the viewer can', () => {
    const at = new Date()
    renderCard(withDoses([given('g1', at, { canEdit: true }), given('g2', new Date(at.getTime() - 60_000), { canEdit: false })]))

    expect(screen.getAllByRole('button', { name: /^Corregir toma de/ })).toHaveLength(1)
  })

  it('past five doses the list is collapsed until «Ver las N tomas»', async () => {
    const user = userEvent.setup()
    const base = Date.now() - 3_600_000
    const doses = Array.from({ length: 7 }, (_, i) => given(`g${i}`, new Date(base - i * 60_000)))
    renderCard(withDoses(doses))

    expect(screen.getAllByText(/por Luis/).length).toBe(1 + 5)
    await user.click(screen.getByRole('button', { name: 'Ver las 7 tomas' }))
    expect(screen.getAllByText(/por Luis/).length).toBe(1 + 7)
    await user.click(screen.getByRole('button', { name: 'Ver menos' }))
    expect(screen.getAllByText(/por Luis/).length).toBe(1 + 5)
  })

  it('opens the dialog to register and to correct', async () => {
    const user = userEvent.setup()
    renderCard(withDoses([given('g1', new Date(), { canEdit: true, mine: true })]))

    await user.click(screen.getByRole('button', { name: 'Registrar toma' }))
    expect(screen.getByRole('dialog', { name: 'Registrar toma' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: /^Corregir toma de/ }))
    expect(screen.getByRole('dialog', { name: 'Corregir toma' })).toBeInTheDocument()
  })

  it('a medication that is no longer used says so and offers no registering', () => {
    const at = new Date(2026, 11, 1, 3, 10)
    renderCard(withDoses([given('g1', at)], { endedAt: new Date(2026, 11, 2).toISOString() }))

    expect(screen.getByText(/^Ya no se usa desde el .* · 1 toma registrada$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar toma' })).not.toBeInTheDocument()
  })

  it('a «solo registro» consultation shows only the name, the badge and the indication', () => {
    renderCard(asNeeded(), { recordOnly: true })

    expect(screen.getByText('en caso de fiebre')).toBeInTheDocument()
    expect(screen.queryByText('Aún no hay tomas registradas.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar toma' })).not.toBeInTheDocument()
  })

  it('a medication with a schedule still gets its own card', () => {
    renderCard({ ...asNeeded(), kind: 'scheduled', indication: null, frequencyHours: 8, durationDays: 7, startTime: '08:00' })

    expect(screen.getByText('c/8 h · 7 días · primera toma 08:00')).toBeInTheDocument()
    expect(screen.queryByText('En caso de')).not.toBeInTheDocument()
  })

  describe('«Ya no se usa» (specs/095, US5)', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('is offered to who manages it, asks first in neutral words and can be cancelled', async () => {
      const user = userEvent.setup()
      renderCard(asNeeded())

      await user.click(screen.getByRole('button', { name: 'Ya no se usa' }))
      const dialog = screen.getByRole('dialog', { name: '¿Ya no se usa este medicamento?' })
      expect(within(dialog).getByText(/No se puede deshacer/)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('ends it with the end route, even with no registered dose', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchMock)
      renderCard(asNeeded())

      await user.click(screen.getByRole('button', { name: 'Ya no se usa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ya no se usa' }))

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
      expect(fetchMock.mock.calls[0][0]).toMatch(/\/consultations\/c1\/medications\/m1\/end$/)
      expect(fetchMock.mock.calls[0][1].method).toBe('POST')
    })

    it('says a sentence and stays open when it could not be saved', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }))
      renderCard(asNeeded())

      await user.click(screen.getByRole('button', { name: 'Ya no se usa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ya no se usa' }))

      expect(await screen.findByText('No pudimos guardar el cambio. Inténtalo de nuevo.')).toBeInTheDocument()
    })

    it('is not offered to who cannot manage, once ended, nor in a «solo registro» consultation', () => {
      renderCard(asNeeded(), { canManage: false })
      expect(screen.queryByRole('button', { name: 'Ya no se usa' })).not.toBeInTheDocument()
    })

    it.each([
      ['ended', { endedAt: new Date(2026, 11, 2).toISOString() }, false],
      ['record only', {}, true],
    ])('%s: no button', (_n, over, recordOnly) => {
      renderCard(asNeeded(over), { recordOnly })
      expect(screen.queryByRole('button', { name: 'Ya no se usa' })).not.toBeInTheDocument()
    })
  })
})
