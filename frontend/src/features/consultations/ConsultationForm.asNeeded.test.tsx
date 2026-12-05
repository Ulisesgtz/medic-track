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

// specs/095 (US4): the reading proposes «en caso de» like any other suggestion: editable, never over what the parent did.
describe('ConsultationForm, the reading proposes «en caso de» (specs/095)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  async function recognizeAs(text: string) {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text } } as never)
  }
  const photo = () => new File(['fake-bytes'], 'receta.jpg', { type: 'image/jpeg' })
  const READING = '1. MOTRIN SUSP. 5 ML EN CASO DE FIEBRE\n2. AMOXICILINA 500 MG cada 8 horas por 7 días'

  it.each(['phone', 'desktop'] as const)('%s: the medication is proposed as «En caso de» with its indication and no schedule', async (variant) => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm(variant)

    await user.upload(screen.getByLabelText('Foto de la receta'), photo())

    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })
    expect(screen.getAllByRole('button', { name: 'En caso de', pressed: true })).toHaveLength(1)
    expect(byId('medications.0.name')).toHaveValue('MOTRIN SUSP.')
    expect(byId('medications.0.indication')).toHaveValue('EN CASO DE FIEBRE')
    expect(byId('medications.0.frequencyHours')).toBeNull()
    expect(byId('medications.1.frequencyHours')).toHaveValue('c/8 h')
    expect(byId('medications.1.indication')).toBeNull()
  })

  it('the parent can go back to «Con horario» and what they chose stays', async () => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })

    await user.click(screen.getAllByRole('button', { name: 'Con horario' })[0])

    expect(byId('medications.0.indication')).toBeNull()
    expect(byId('medications.0.frequencyHours')).not.toBeNull()
  })

  it('a row where the parent already typed a schedule is left as it was', async () => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm('phone')
    await user.type(byId('medications.0.frequencyHours'), 'c/6 h')

    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })

    expect(byId('medications.0.frequencyHours')).toHaveValue('c/6 h')
    expect(byId('medications.0.indication')).toBeNull()
  })

  it('a second photo keeps a row the parent edited whole, name included, and the new reading goes to the rows they did not touch', async () => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })
    await user.type(byId('medications.0.indication'), ' o dolor')

    await recognizeAs('1. PARACETAMOL 500 MG cada 6 horas por 3 días')
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('PARACETAMOL'), { timeout: 5000 })
    expect(byId('medications.0.name')).toHaveValue('MOTRIN SUSP.')
    expect(byId('medications.0.indication')).toHaveValue('EN CASO DE FIEBRE o dolor')
    expect(byId('medications.1.frequencyHours')).toHaveValue('c/6 h')
    expect(screen.getAllByRole('button', { name: 'En caso de', pressed: true })).toHaveLength(1)
  }, 15000)

  it('a second photo keeps an edited «En caso de» row that the first reading added (not only the first row)', async () => {
    await recognizeAs('1. AMOXICILINA 500 MG cada 8 horas por 7 días\n2. NIMESULIDA 100 MG EN CASO DE DOLOR')
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('NIMESULIDA'), { timeout: 5000 })
    await user.type(byId('medications.1.indication'), ' o molestia')

    await recognizeAs('1. PARACETAMOL 500 MG cada 6 horas por 3 días')
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(byId('medications.0.name')).toHaveValue('PARACETAMOL'), { timeout: 5000 })
    expect(byId('medications.1.name')).toHaveValue('NIMESULIDA')
    expect(byId('medications.1.indication')).toHaveValue('EN CASO DE DOLOR o molestia')
    expect(screen.getAllByRole('button', { name: 'En caso de', pressed: true })).toHaveLength(1)
  }, 15000)

  it('in an edit the reading never changes the kind of a medication that is already saved', async () => {
    await recognizeAs('1. MOTRIN SUSP. 5 ML EN CASO DE FIEBRE\n2. AMOXICILINA 500 MG cada 8 horas por 7 días')
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const values = {
      doctorName: 'Dra. López',
      doctorId: null,
      consultDate: '2026-01-15',
      notes: '',
      symptomCodes: [],
      recordOnly: false,
      medications: [{ medicationId: 'm1', name: '', kind: 'scheduled' as const, indication: '', frequencyHours: '', durationDays: '', startTime: '' }],
    }
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/nueva']}>
          <Routes>
            <Route
              path="/nueva"
              element={
                <ConsultationForm
                  childId="child-1"
                  variant="phone"
                  cancelTo="/hijo"
                  onSuccess={vi.fn()}
                  edit={{ consultationId: 'c1', values, version: 'v1', flags: {}, symptoms: [] }}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, photo())

    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })
    expect(byId('medications.0.indication')).toBeNull()
    expect(byId('medications.0.frequencyHours')).not.toBeNull()
    expect(byId('medications.1.indication')).toBeNull()
  }, 15000)

  it('a second photo removes the row the reading added, not the one the parent added afterwards', async () => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))
    await user.type(byId('medications.2.name'), 'Vitamina D')

    await recognizeAs('1. PARACETAMOL 500 MG cada 6 horas por 3 días')
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(byId('medications.0.name')).toHaveValue('PARACETAMOL'), { timeout: 5000 })
    expect(byId('medications.1.name')).toHaveValue('Vitamina D')
    expect(byId('medications.2.name')).toBeNull()
  }, 15000)

  it('a second photo never fills a row the parent typed by hand: what it reads goes to the other rows', async () => {
    await recognizeAs('1. AMOXICILINA 500 MG cada 8 horas por 7 días')
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.0.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))
    await user.type(byId('medications.1.name'), 'Vitamina D')

    await recognizeAs('1. PARACETAMOL 500 MG cada 6 horas por 3 días\n2. NIMESULIDA 100 MG EN CASO DE DOLOR')
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(byId('medications.2.name')).toHaveValue('NIMESULIDA'), { timeout: 5000 })
    expect(byId('medications.1.name')).toHaveValue('Vitamina D')
    expect(byId('medications.1.frequencyHours')).toHaveValue('')
    expect(byId('medications.1.durationDays')).toHaveValue('')
    expect(byId('medications.1.indication')).toBeNull()
    expect(byId('medications.0.name')).toHaveValue('PARACETAMOL')
    expect(byId('medications.2.indication')).toHaveValue('EN CASO DE DOLOR')
    expect(screen.getAllByRole('button', { name: 'En caso de', pressed: true })).toHaveLength(1)
  }, 15000)

  it('a second photo takes back what the first one proposed, kind included', async () => {
    await recognizeAs(READING)
    const user = userEvent.setup()
    renderForm('phone')
    await user.upload(screen.getByLabelText('Foto de la receta'), photo())
    await waitFor(() => expect(byId('medications.1.name')).toHaveValue('AMOXICILINA'), { timeout: 5000 })

    await recognizeAs('1. PARACETAMOL 500 MG cada 6 horas por 3 días')
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['otra'], 'otra.jpg', { type: 'image/jpeg' }))

    await waitFor(() => expect(byId('medications.0.name')).toHaveValue('PARACETAMOL'), { timeout: 5000 })
    expect(byId('medications.0.indication')).toBeNull()
    expect(byId('medications.0.frequencyHours')).toHaveValue('c/6 h')
    expect(screen.getAllByRole('button', { name: 'Con horario', pressed: true }).length).toBeGreaterThan(0)
  })
})
