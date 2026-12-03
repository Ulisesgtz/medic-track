import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConsultationForm } from './ConsultationForm'

vi.mock('tesseract.js', () => ({
  default: { recognize: vi.fn().mockResolvedValue({ data: { text: '' } }) },
}))
vi.mock('../../shared/catalog/useCatalog', () => ({
  SYMPTOMS_QUERY_KEY: ['catalog', 'symptoms'],
  useSymptoms: () => ({ data: [], isPending: false, isError: false }),
}))

function renderForm(variant: 'phone' | 'desktop') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onSuccess = vi.fn()
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/nueva']}>
        <Routes>
          <Route path="/nueva" element={<ConsultationForm childId="child-1" variant={variant} cancelTo="/hijo" onSuccess={onSuccess} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onSuccess }
}

const byId = (id: string) => document.getElementById(id) as HTMLInputElement
const kindButton = (name: string) => screen.getByRole('button', { name })

async function fillConsultation(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Doctor'), 'Dra. López')
  await user.type(screen.getByLabelText('Fecha'), '2026-01-15')
  await user.upload(screen.getByLabelText('Foto de la receta'), new File(['fake-bytes'], 'receta.jpg', { type: 'image/jpeg' }))
  await user.type(byId('medications.0.name'), 'Motrin 5 ml')
}

describe('ConsultationForm, a medication «en caso de» (specs/095)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it.each(['phone', 'desktop'] as const)('%s: starts with a schedule; choosing «En caso de» swaps the schedule for the indication', async (variant) => {
    const user = userEvent.setup()
    renderForm(variant)
    expect(kindButton('Con horario')).toHaveAttribute('aria-pressed', 'true')
    expect(byId('medications.0.frequencyHours')).not.toBeNull()
    expect(byId('medications.0.indication')).toBeNull()

    await user.click(kindButton('En caso de'))

    expect(kindButton('En caso de')).toHaveAttribute('aria-pressed', 'true')
    expect(byId('medications.0.frequencyHours')).toBeNull()
    expect(byId('medications.0.durationDays')).toBeNull()
    expect(byId('medications.0.startTime')).toBeNull()
    expect(byId('medications.0.indication')).not.toBeNull()
  })

  it('sends the indication and no schedule, and does not ask for what it does not have', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'consultation-1', medications: [] }) })
    vi.stubGlobal('fetch', fetchMock)
    const { onSuccess } = renderForm('phone')
    await fillConsultation(user)
    await user.click(kindButton('En caso de'))
    await user.type(byId('medications.0.indication'), '  en caso de fiebre  ')

    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body.medications).toEqual([{ name: 'Motrin 5 ml', kind: 'as_needed', indication: 'en caso de fiebre' }])
  })

  it('an empty indication is not sent: the field says what to write and the list names it', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderForm('desktop')
    await fillConsultation(user)
    await user.click(kindButton('En caso de'))

    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    expect(await screen.findByText('Escribe cuándo se da, como lo indicó el médico.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Falta: cuándo se da.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the counter only close to the 200 characters', async () => {
    const user = userEvent.setup()
    renderForm('phone')
    await user.click(kindButton('En caso de'))
    expect(screen.queryByText(/de 200$/)).not.toBeInTheDocument()

    await user.click(byId('medications.0.indication'))
    await user.paste('x'.repeat(165))

    expect(screen.getByText('165 de 200')).toBeInTheDocument()
  })

  it('going back to «Con horario» drops the indication, and the schedule is asked again', async () => {
    const user = userEvent.setup()
    renderForm('phone')
    await user.click(kindButton('En caso de'))
    await user.type(byId('medications.0.indication'), 'si hay dolor')

    await user.click(kindButton('Con horario'))
    await user.click(kindButton('En caso de'))

    expect(byId('medications.0.indication').value).toBe('')
  })
})
