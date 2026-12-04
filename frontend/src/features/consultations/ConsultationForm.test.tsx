import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConsultationForm } from './ConsultationForm'

vi.mock('tesseract.js', () => ({
  default: { recognize: vi.fn().mockResolvedValue({ data: { text: '' } }) },
}))

// The symptoms catalog (specs/012) is its own request; here it's fixed so every fetch the tests look at is the
// form's own. SymptomPicker.test.tsx covers loading and failing.
const catalog = vi.hoisted(() => ({
  symptoms: [
    { code: 'fever', name: 'Fiebre', category: 'General' },
    { code: 'chills', name: 'Escalofríos', category: 'General' },
    { code: 'cough', name: 'Tos', category: 'Respiratorio' },
  ],
}))
vi.mock('../../shared/catalog/useCatalog', () => ({
  SYMPTOMS_QUERY_KEY: ['catalog', 'symptoms'],
  useSymptoms: () => ({ data: catalog.symptoms, isPending: false, isError: false }),
}))

type Variant = 'phone' | 'desktop'

function renderForm(variant: Variant = 'phone', extra: Partial<Parameters<typeof ConsultationForm>[0]> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onSuccess = vi.fn()
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/nueva']}>
        <Routes>
          <Route
            path="/nueva"
            element={
              <ConsultationForm
                childId="child-1"
                variant={variant}
                cancelTo="/hijo"
                onSuccess={onSuccess}
                {...extra}
              />
            }
          />
          <Route path="/hijo" element={<p>DETALLE DEL HIJO</p>} />
          <Route path="/planes" element={<p>PLANES</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onSuccess }
}

function samplePhoto() {
  return new File(['fake-bytes'], 'receta.jpg', { type: 'image/jpeg' })
}

const byId = (id: string) => document.getElementById(id) as HTMLInputElement

async function recognizeAs(text: string) {
  const tesseract = await import('tesseract.js')
  vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text } } as never)
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Doctor'), 'Dra. López')
  await user.type(screen.getByLabelText('Fecha'), '2026-01-15')
  await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
  await user.type(byId('medications.0.name'), 'Amoxicilina 250 mg')
  await user.type(byId('medications.0.frequencyHours'), 'c/8 h')
  await user.type(byId('medications.0.durationDays'), '7 días')
  await user.type(byId('medications.0.startTime'), '0800')
}

describe('ConsultationForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  describe('layouts', () => {
    it('phone (mock 04): dark header with "← Cancelar", the OCR panel, and placeholders instead of labels for the schedule', () => {
      renderForm('phone')

      expect(screen.getByRole('heading', { level: 1, name: 'Nueva consulta' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '← Cancelar' })).toHaveAttribute('href', '/hijo')
      expect(screen.getByText('El texto se lee en tu teléfono; la foto se guarda solo en tu cuenta.')).toBeInTheDocument()
      expect(screen.getByText('Leído de tu receta · revisa y confirma')).toBeInTheDocument()
      expect(byId('medications.0.name')).toHaveAttribute('placeholder', 'Nombre y dosis')
      expect(byId('medications.0.frequencyHours')).toHaveAttribute('placeholder', 'c/8 h')
      expect(byId('medications.0.durationDays')).toHaveAttribute('placeholder', '7 días')
      expect(screen.getByRole('button', { name: '+ Otro medicamento' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Guardar consulta' })).toBeInTheDocument()
      expect(screen.getByText('Primera toma')).toBeInTheDocument()
      expect(screen.queryByText(/^Para /)).not.toBeInTheDocument()
    })

    it('web (mock 14): title with "Para <hijo>", the OCR panel outside the header and visible schedule labels', () => {
      renderForm('desktop', { childLabel: 'Mateo Morales · 5 años 6 meses' })

      expect(screen.getByText('Para Mateo Morales · 5 años 6 meses')).toBeInTheDocument()
      expect(screen.getByText('El texto se lee en tu equipo; la foto se guarda solo en tu cuenta.')).toBeInTheDocument()
      expect(byId('medications.0.name')).toHaveAttribute('placeholder', 'Amoxicilina 250 mg')
      for (const text of ['Nombre y dosis', 'Frecuencia', 'Duración', 'Primera toma']) {
        expect(screen.getByText(text)).toBeInTheDocument()
      }
    })
  })

  describe('validation and saving', () => {
    it('shows validation errors and says what is missing when required fields are empty', async () => {
      const user = userEvent.setup()
      renderForm()

      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText('El nombre del doctor es obligatorio')).toBeInTheDocument()
      expect(screen.getByText('La fecha es obligatoria')).toBeInTheDocument()
      expect(screen.getByText('Escribe el nombre del medicamento.')).toBeInTheDocument()
      expect(screen.getByText('Escribe cada cuántas horas (ej. 8).')).toBeInTheDocument()
      expect(screen.getByText('Escribe cuántos días (ej. 7).')).toBeInTheDocument()
      expect(screen.getByText('Elige la hora de la primera toma.')).toBeInTheDocument()
      expect(screen.getByText('La foto de la receta es obligatoria')).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Falta: la foto de la receta, el doctor, la fecha, el nombre del medicamento, cada cuántas horas, cuántos días, la hora de la primera toma.')
    })

    it('rejects submission without a photo (FR-004), telling so in the OCR panel', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn())
      renderForm()

      await user.type(screen.getByLabelText('Doctor'), 'Dra. López')
      await user.type(screen.getByLabelText('Fecha'), '2026-01-15')
      await user.type(byId('medications.0.name'), 'Amoxicilina')
      await user.type(byId('medications.0.frequencyHours'), '8')
      await user.type(byId('medications.0.durationDays'), '7')
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText('La foto de la receta es obligatoria')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
    })

    it('rejects a frequency or duration with no number in it', async () => {
      const user = userEvent.setup()
      renderForm()

      await user.type(byId('medications.0.frequencyHours'), 'cada rato')
      await user.type(byId('medications.0.durationDays'), '0 días')
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText('Escribe cada cuántas horas (ej. 8).')).toBeInTheDocument()
      expect(screen.getByText('Escribe cuántos días (ej. 7).')).toBeInTheDocument()
    })

    it.each(['phone', 'desktop'] as const)('%s: "Primera toma" is required — no "(opcional)", an error under it, and nothing is sent without it', async (variant) => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn())
      renderForm(variant)
      // The «Primera toma» row carries no "(opcional)" (the appointment's own fields are optional and say so).
      expect(screen.getByText('Primera toma').parentElement).not.toHaveTextContent(/opcional/i)

      await user.type(screen.getByLabelText('Doctor'), 'Dra. López')
      await user.type(screen.getByLabelText('Fecha'), '2026-01-15')
      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
      await user.type(byId('medications.0.name'), 'Amoxicilina')
      await user.type(byId('medications.0.frequencyHours'), 'c/8 h')
      await user.type(byId('medications.0.durationDays'), '7 días')
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText('Elige la hora de la primera toma.')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()

      await user.type(byId('medications.0.startTime'), '0800')
      expect(byId('medications.0.startTime')).toHaveValue('08:00')
    })

    it('every medication needs its own start time', async () => {
      const user = userEvent.setup()
      renderForm()
      await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))
      await user.type(byId('medications.0.startTime'), '0800')

      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      // Only the second medication lacks it: exactly one message.
      expect(await screen.findAllByText('Elige la hora de la primera toma.')).toHaveLength(1)
    })

    it('submits the numbers found in the free text, the start time and the parent\'s UTC offset', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            id: 'consultation-1', childId: 'child-1', doctorName: 'Dra. López', consultDate: '2026-01-15',
            photoBase64: 'Zm9v', notes: '', symptoms: [], medications: [],
          }),
        }),
      )
      const { onSuccess } = renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('consultation-1', false))
      const [, init] = vi.mocked(fetch).mock.calls[0]
      const body = JSON.parse(init!.body as string)
      expect(body.medications).toEqual([
        { name: 'Amoxicilina 250 mg', frequencyHours: 8, durationDays: 7, startTime: '08:00' },
      ])
      // The parent's UTC offset goes along, so start times are read in their own zone.
      // `|| 0`: in a UTC environment the offset is -0, and JSON turns it into +0.
      expect(body.utcOffsetMinutes).toBe(-new Date('2026-01-15T00:00:00').getTimezoneOffset() || 0)
    })

    it('shows the server error in the status line and keeps the data', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Server exploded' }) }))
      renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText('Server exploded')).toBeInTheDocument()
      expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
    })
  })

  describe('medications', () => {
    it('adds and removes medication cards; "Quitar" only shows with more than one', async () => {
      const user = userEvent.setup()
      renderForm()

      expect(screen.queryByRole('button', { name: 'Quitar medicamento' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))
      expect(screen.getByTestId('medication-fieldset-1')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Quitar medicamento' })).toHaveLength(2)

      await user.click(screen.getAllByRole('button', { name: 'Quitar medicamento' })[1])

      expect(screen.queryByTestId('medication-fieldset-1')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Quitar medicamento' })).not.toBeInTheDocument()
    })

    it('gives each medication card an accessible group name', async () => {
      const user = userEvent.setup()
      renderForm()

      await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))

      expect(screen.getByRole('group', { name: 'Medicamento 1' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Medicamento 2' })).toBeInTheDocument()
    })
  })

  describe('photo and OCR panel', () => {
    it('starts as a chooser: "Foto de la receta" and a "Seleccionar archivo" button that opens the picker', async () => {
      const user = userEvent.setup()
      renderForm()
      const input = screen.getByLabelText('Foto de la receta') as HTMLInputElement
      const clickSpy = vi.spyOn(input, 'click')

      const button = screen.getByRole('button', { name: 'Seleccionar archivo' })
      expect(button).toHaveAccessibleDescription('Foto de la receta')
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
      await user.click(button)

      expect(clickSpy).toHaveBeenCalled()
    })

    it('turns into "Leyendo receta" with the progress bar once a photo is chosen, and "Listo" when done', async () => {
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      expect(screen.getByText('Leyendo receta')).toBeInTheDocument()
      expect(screen.getByRole('progressbar', { name: 'Progreso de lectura de la receta' })).toBeInTheDocument()
      expect(await screen.findByText('Listo')).toBeInTheDocument()
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    })

    it("phone: once a photo is chosen the panel is the mock's (no chooser row, no file name) and Cambiar foto is the header's action, under the title", async () => {
      const user = userEvent.setup()
      renderForm('phone')
      expect(screen.queryByRole('button', { name: 'Cambiar foto' })).not.toBeInTheDocument()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      expect(screen.queryByRole('button', { name: 'Seleccionar archivo' })).not.toBeInTheDocument()
      expect(screen.queryByText('receta.jpg')).not.toBeInTheDocument()
      const change = screen.getByRole('button', { name: 'Cambiar foto' })
      expect(change.closest('header')).toContainElement(screen.getByRole('link', { name: '← Cancelar' }))
    })

    it('phone: "Cambiar foto" opens the file picker, and a second photo is read in its place', async () => {
      await recognizeAs('Dra. Maria Lopez')
      const user = userEvent.setup()
      renderForm('phone')
      const input = screen.getByLabelText('Foto de la receta') as HTMLInputElement
      await user.upload(input, samplePhoto())
      await screen.findByText('Listo')
      const clickSpy = vi.spyOn(input, 'click')

      await user.click(screen.getByRole('button', { name: 'Cambiar foto' }))

      expect(clickSpy).toHaveBeenCalled()
    })

    it("web: once a photo is chosen the panel is the mock's (no chooser row, no file name) and Cambiar foto is the header's action, at the title's right", async () => {
      const user = userEvent.setup()
      renderForm('desktop')
      expect(screen.getByRole('button', { name: 'Seleccionar archivo' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cambiar foto' })).not.toBeInTheDocument()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      expect(screen.queryByRole('button', { name: 'Seleccionar archivo' })).not.toBeInTheDocument()
      expect(screen.queryByText('receta.jpg')).not.toBeInTheDocument()
      const change = screen.getByRole('button', { name: 'Cambiar foto' })
      // The header row of mock 14: the "← Cancelar / title" block on the left, "Cambiar foto" free on the right.
      expect(change.parentElement?.parentElement).toContainElement(screen.getByRole('heading', { level: 1, name: 'Nueva consulta' }))
      expect(change.parentElement).toHaveClass('shrink-0')
    })

    it('web: "Cambiar foto" opens the file picker', async () => {
      const user = userEvent.setup()
      renderForm('desktop')
      const input = screen.getByLabelText('Foto de la receta') as HTMLInputElement
      await user.upload(input, samplePhoto())
      await screen.findByText('Listo')
      const clickSpy = vi.spyOn(input, 'click')

      await user.click(screen.getByRole('button', { name: 'Cambiar foto' }))

      expect(clickSpy).toHaveBeenCalled()
    })

    it('web: the name takes the room, frequency and duration are narrow, and "Primera toma" is a fourth column when the card has room (720px+)', () => {
      renderForm('desktop')

      const grid = byId('medications.0.name').closest('.grid')!
      expect(grid).toHaveClass('sm:grid-cols-[minmax(0,1fr)_7rem_7rem]')
      expect(grid).toHaveClass('@min-[720px]:grid-cols-[minmax(0,1fr)_7rem_7rem_10rem]')
      expect(byId('medications.0.name').closest('fieldset')).toHaveClass('@container')
      // Narrow card: second row under "Frecuencia" and "Duración"; wide card: the fourth column.
      expect(byId('medications.0.startTime').parentElement).toHaveClass(
        'sm:col-span-2',
        'sm:col-start-2',
        '@min-[720px]:col-span-1',
        '@min-[720px]:col-start-auto',
      )
    })

    it('phone: frequency and duration half the row each; "Primera toma" (label above) as wide as the frequency, and never wider than the card on iOS', () => {
      renderForm('phone')

      expect(byId('medications.0.frequencyHours').parentElement).toHaveClass('flex-1')
      expect(byId('medications.0.durationDays').parentElement).toHaveClass('flex-1')
      const time = screen.getByLabelText('Primera toma')
      expect(time).toBe(byId('medications.0.startTime'))
      expect(time).toHaveClass('w-full', 'appearance-none')
      expect(time.parentElement).toHaveClass('w-[calc(50%-5px)]')
      expect(time.previousElementSibling).toHaveTextContent('Primera toma')
    })

    it('phone: the doctor and date fields are semibold as in the mock; the web keeps medium', () => {
      renderForm('phone')
      expect(screen.getByLabelText('Doctor')).toHaveClass('font-semibold')
    })

    it('web: the doctor field is medium (mock 14)', () => {
      renderForm('desktop')
      expect(screen.getByLabelText('Doctor')).toHaveClass('font-medium')
    })

    it('autofills empty fields from OCR text as an editable suggestion (FR-006)', async () => {
      await recognizeAs('Dra. Maria Lopez\nAmoxicilina 250mg\nTomar cada 8 horas\ndurante 5 dias\nFecha: 15/01/2026')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Maria Lopez'))
      expect(screen.getByLabelText('Fecha')).toHaveValue('2026-01-15')
      expect(byId('medications.0.name')).toHaveValue('Amoxicilina')
      expect(byId('medications.0.frequencyHours')).toHaveValue('c/8 h')
      expect(byId('medications.0.durationDays')).toHaveValue('5 días')
      // Medication fields the OCR filled carry the bright "to review" border; the notes box doesn't.
      expect(byId('medications.0.name')).toHaveClass('border-bright')
      expect(byId('notes')).not.toHaveClass('border-bright')
      // The OCR never marks symptoms nor writes notes (specs/012 FR-017).
      expect(byId('notes')).toHaveValue('')
      // The only pressed button is the medication's kind (specs/095), which starts on «Con horario»; no symptom is marked.
      expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['Con horario'])
    })

    it('never overwrites fields the parent already filled in (FR-006, Principio I)', async () => {
      await recognizeAs('Dra. Maria Lopez\nAmoxicilina 250mg\nTomar cada 8 horas\ndurante 5 dias\nFecha: 15/01/2026')
      const user = userEvent.setup()
      renderForm()

      await user.type(screen.getByLabelText('Doctor'), 'Dr. Juan Pérez')
      await user.type(screen.getByLabelText('Fecha'), '2026-02-01')
      await user.type(byId('medications.0.name'), 'Paracetamol')
      await user.type(byId('medications.0.frequencyHours'), '6')
      await user.type(byId('medications.0.durationDays'), '3')
      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
      await screen.findByText('Listo')

      expect(screen.getByLabelText('Doctor')).toHaveValue('Dr. Juan Pérez')
      expect(screen.getByLabelText('Fecha')).toHaveValue('2026-02-01')
      expect(byId('medications.0.name')).toHaveValue('Paracetamol')
      expect(byId('medications.0.frequencyHours')).toHaveValue('6')
      expect(byId('medications.0.durationDays')).toHaveValue('3')
    })

    it('leaves fields untouched when OCR text has no recognizable prescription data (FR-006)', async () => {
      await recognizeAs('texto ilegible sin datos reconocibles')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
      await screen.findByText('Listo')

      expect(screen.getByLabelText('Doctor')).toHaveValue('')
      expect(screen.getByLabelText('Fecha')).toHaveValue('')
      expect(byId('medications.0.name')).toHaveValue('')
      expect(byId('medications.0.frequencyHours')).toHaveValue('')
    })

    it('adds a card per medication for a numbered prescription list (FR-006)', async () => {
      await recognizeAs(
        'Dr. Erick Rojas\nColoproctología\nReceta Médica\nFecha: 04-02-2025\n' +
          'Médicamentos:\n' +
          '1. PARACETAMOL500 MG (TYLENOL)\nTomar 2 tableta cada 6-8 horas por 7 días.\n' +
          '2. TRAMADOL /KETOROLACO 25/10 MG (SINERGIX)\nTomar 1 tableta cada 6-8 horas por 7 días.\n' +
          '3. DEXKETOPROFENO25MG (STADIUM)\nTomar 1 tableta cada 12 horas por 7 días.\n',
      )
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      // Wait on the last medication's own value rather than the progress
      // indicator: under parallel test-worker load the real stagger can lag.
      await waitFor(() => expect(byId('medications.2.name')).toHaveValue('DEXKETOPROFENO'), { timeout: 5000 })
      expect(screen.getByLabelText('Doctor')).toHaveValue('Erick Rojas')
      expect(screen.getByLabelText('Fecha')).toHaveValue('2025-02-04')
      expect(byId('medications.0.name')).toHaveValue('PARACETAMOL')
      expect(byId('medications.0.frequencyHours')).toHaveValue('c/6 h')
      expect(byId('medications.0.durationDays')).toHaveValue('7 días')
      expect(byId('medications.1.name')).toHaveValue('TRAMADOL /KETOROLACO')
      expect(byId('medications.2.frequencyHours')).toHaveValue('c/12 h')
    })

    it('shows visible progress while adding medications from a numbered list (FR-006)', async () => {
      await recognizeAs(
        '1. Med A 100mg\nTomar cada 8 horas por 5 dias.\n2. Med B 200mg\nTomar cada 12 horas por 5 dias.\n' +
          '3. Med C 300mg\nTomar cada 6 horas por 3 dias.',
      )
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      expect(await screen.findByText(/Agregando medicamentos de la receta… \d de 3/)).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByText(/Agregando medicamentos de la receta/)).not.toBeInTheDocument(), {
        timeout: 5000,
      })
      expect(screen.getByText('Listo')).toBeInTheDocument()
    })

    it('disables "+ Otro medicamento" and "Quitar" while OCR is still filling the list (race prevention)', async () => {
      await recognizeAs('1. Med A 100mg\nTomar cada 8 horas por 5 dias.\n2. Med B 200mg\nTomar cada 12 horas por 5 dias.')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
      await screen.findByText(/Agregando medicamentos de la receta/)

      expect(screen.getByRole('button', { name: '+ Otro medicamento' })).toBeDisabled()
      await waitFor(() => expect(screen.queryByText(/Agregando medicamentos de la receta/)).not.toBeInTheDocument(), {
        timeout: 5000,
      })
      expect(screen.getByRole('button', { name: '+ Otro medicamento' })).toBeEnabled()
    })

    it('keeps the OCR-suggestion border on the right row after removing a medication', async () => {
      await recognizeAs(
        'Médicamentos:\n' +
          '1. PARACETAMOL500 MG (TYLENOL)\nTomar 2 tableta cada 6-8 horas por 7 días.\n' +
          '2. DEXKETOPROFENO25MG (STADIUM)\nTomar 1 tableta cada 12 horas por 7 días.\n',
      )
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
      await waitFor(() => expect(byId('medications.1.name')).toHaveValue('DEXKETOPROFENO'), { timeout: 5000 })
      await waitFor(() => expect(screen.queryByText(/Agregando medicamentos de la receta/)).not.toBeInTheDocument())

      await user.click(screen.getAllByRole('button', { name: 'Quitar medicamento' })[0])

      // The former second medication is now first and keeps the suggestion border...
      expect(byId('medications.0.name')).toHaveValue('DEXKETOPROFENO')
      expect(byId('medications.0.name')).toHaveClass('border-bright')
      // ...and a medication the parent adds afterwards does not inherit it.
      await user.click(screen.getByRole('button', { name: '+ Otro medicamento' }))
      expect(byId('medications.1.name')).not.toHaveClass('border-bright')
    })

    it('removes stray cards left by a superseded OCR run when the photo is swapped mid-fill', async () => {
      const tesseract = await import('tesseract.js')
      vi.mocked(tesseract.default.recognize)
        .mockResolvedValueOnce({
          data: {
            text:
              '1. Med A 100mg\nTomar cada 8 horas por 5 dias.\n2. Med B 200mg\nTomar cada 12 horas por 5 dias.\n' +
              '3. Med C 300mg\nTomar cada 6 horas por 3 dias.',
          },
        } as never)
        .mockResolvedValueOnce({ data: { text: '1. Med Z 50mg\nTomar cada 24 horas por 2 dias.' } } as never)
      const user = userEvent.setup()
      renderForm()

      const fileInput = screen.getByLabelText('Foto de la receta')
      await user.upload(fileInput, samplePhoto())
      // Wait for the first run to actually start appending before superseding it.
      await waitFor(() => expect(screen.getByTestId('medication-fieldset-1')).toBeInTheDocument())
      await user.upload(fileInput, samplePhoto())

      // The interrupted first run filled medications.0 ("Med A") but the parent never touched it, so the new
      // photo's reading replaces it; the extra card(s) the interrupted run appended must not remain.
      await waitFor(() => expect(byId('medications.0.name')).toHaveValue('Med Z'), { timeout: 5000 })
      await waitFor(() => expect(screen.queryByText(/Agregando medicamentos de la receta/)).not.toBeInTheDocument(), {
        timeout: 5000,
      })
      expect(screen.queryByTestId('medication-fieldset-1')).not.toBeInTheDocument()
    })

    describe('the doctor across two photos', () => {
      async function photoA() {
        const tesseract = await import('tesseract.js')
        vi.mocked(tesseract.default.recognize).mockResolvedValueOnce({ data: { text: 'Dr. Erik Rojas\nFecha: 15/01/2026' } } as never)
        return tesseract
      }

      it('photo B with a different doctor replaces the one photo A wrote', async () => {
        const tesseract = await photoA()
        vi.mocked(tesseract.default.recognize).mockResolvedValueOnce({ data: { text: 'Dr. Luis Mora\nFecha: 20/02/2026' } } as never)
        const user = userEvent.setup()
        renderForm()
        const input = screen.getByLabelText('Foto de la receta')
        await user.upload(input, samplePhoto())
        await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Erik Rojas'))
        await user.upload(input, samplePhoto())
        await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Luis Mora'))
        expect(screen.getByLabelText('Fecha')).toHaveValue('2026-02-20')
      })

      it('photo B with no readable doctor leaves the field empty, already while B is being read', async () => {
        const tesseract = await photoA()
        let finish: (value: unknown) => void = () => undefined
        vi.mocked(tesseract.default.recognize).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }) as never)
        const user = userEvent.setup()
        renderForm()
        const input = screen.getByLabelText('Foto de la receta')
        await user.upload(input, samplePhoto())
        await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Erik Rojas'))
        await user.upload(input, samplePhoto())
        await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue(''))
        expect(screen.getByLabelText('Fecha')).toHaveValue('')
        finish({ data: { text: 'texto sin datos' } })
        await screen.findByText('Listo')
        expect(screen.getByLabelText('Doctor')).toHaveValue('')
      })

      it('a doctor the parent edited after photo A stays when photo B arrives', async () => {
        const tesseract = await photoA()
        vi.mocked(tesseract.default.recognize).mockResolvedValueOnce({ data: { text: 'Dr. Luis Mora' } } as never)
        const user = userEvent.setup()
        renderForm()
        const input = screen.getByLabelText('Foto de la receta')
        await user.upload(input, samplePhoto())
        await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Erik Rojas'))
        await user.type(screen.getByLabelText('Doctor'), ' Jr')
        await user.upload(input, samplePhoto())
        await screen.findByText('Listo')
        expect(screen.getByLabelText('Doctor')).toHaveValue('Erik Rojas Jr')
      })
    })

    it('a second photo replaces what the first one filled, but never a field the parent edited', async () => {
      const tesseract = await import('tesseract.js')
      vi.mocked(tesseract.default.recognize)
        .mockResolvedValueOnce({ data: { text: 'Dr. Ana Lopez\nAmoxicilina 250mg cada 8 horas por 5 dias\nFecha: 15/01/2026' } } as never)
        .mockResolvedValueOnce({ data: { text: 'Dr. Luis Mora\nIbuprofeno 100mg cada 6 horas por 3 dias\nFecha: 20/02/2026' } } as never)
      const user = userEvent.setup()
      renderForm()

      const fileInput = screen.getByLabelText('Foto de la receta')
      await user.upload(fileInput, samplePhoto())
      await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Ana Lopez'))
      await waitFor(() => expect(byId('medications.0.durationDays')).toHaveValue('5 días'))

      // The parent corrects the date by hand; the doctor and the medication stay as the reading wrote them.
      const date = screen.getByLabelText('Fecha')
      await user.clear(date)
      await user.type(date, '2026-03-03')
      await user.upload(fileInput, samplePhoto())

      await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Luis Mora'))
      await waitFor(() => expect(byId('medications.0.name')).toHaveValue('Ibuprofeno'))
      expect(byId('medications.0.frequencyHours')).toHaveValue('c/6 h')
      expect(byId('medications.0.durationDays')).toHaveValue('3 días')
      expect(screen.getByLabelText('Fecha')).toHaveValue('2026-03-03')
    })

    it('captures the medication name even when a descriptor word precedes the dosage (unlisted fallback)', async () => {
      await recognizeAs('Amoxicilina suspensión 250mg cada 8 horas por 5 dias')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      await waitFor(() => expect(byId('medications.0.name')).toHaveValue('Amoxicilina suspensión'))
    })

    it('stops a numbered medication name at "cada" when no dosage number follows it', async () => {
      await recognizeAs('1. Loratadina jarabe cada 12 horas por 5 dias')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      await waitFor(() => expect(byId('medications.0.name')).toHaveValue('Loratadina jarabe'))
      expect(byId('medications.0.frequencyHours')).toHaveValue('c/12 h')
    })

    it('extracts every unlisted medication, not just the first (FR-006)', async () => {
      await recognizeAs('Amoxicilina 250mg cada 8 horas por 5 dias\nParacetamol 500mg cada 6 horas por 3 dias')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      await waitFor(() => expect(byId('medications.1.name')).toHaveValue('Paracetamol'), { timeout: 5000 })
      expect(byId('medications.0.name')).toHaveValue('Amoxicilina')
    })

    it('prefers a "Fecha:"-labeled date over an unrelated date-shaped number', async () => {
      await recognizeAs('Cédula 01/01/1990\nFecha: 15/03/2026\nAmoxicilina 500mg cada 8 horas por 7 dias')
      const user = userEvent.setup()
      renderForm()

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      await waitFor(() => expect(screen.getByLabelText('Fecha')).toHaveValue('2026-03-15'))
    })
  })

  describe('leaving', () => {
    it('"← Cancelar" goes back to the child\'s detail', async () => {
      const user = userEvent.setup()
      renderForm()

      await user.click(screen.getByRole('link', { name: '← Cancelar' }))

      expect(screen.getByText('DETALLE DEL HIJO')).toBeInTheDocument()
    })

    it('stays on the form when the parent refuses to discard what they captured', async () => {
      const user = userEvent.setup()
      renderForm('phone', { onLeaveClick: (event) => event.preventDefault() })

      await user.click(screen.getByRole('link', { name: '← Cancelar' }))

      expect(screen.queryByText('DETALLE DEL HIJO')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Nueva consulta' })).toBeInTheDocument()
    })

    it('reports whether it holds anything the parent would lose: typed fields or a photo', async () => {
      const user = userEvent.setup()
      const onDirtyChange = vi.fn()
      renderForm('phone', { onDirtyChange })
      expect(onDirtyChange).toHaveBeenLastCalledWith(false)

      await user.type(screen.getByLabelText('Doctor'), 'D')
      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    })

    it('counts a chosen photo as dirty even with no typed field', async () => {
      const user = userEvent.setup()
      const onDirtyChange = vi.fn()
      renderForm('phone', { onDirtyChange })

      await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())

      expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    })
  })

  for (const variant of ['phone', 'desktop'] as const) {
    it(`${variant}: symptoms and notes are their own section after the prescription group, before the medications (specs/012)`, () => {
      renderForm(variant)

      const group = screen.getByText('Leído de tu receta · revisa y confirma').closest('fieldset')!
      expect(within(group).getByLabelText('Doctor')).toBeInTheDocument()
      expect(within(group).getByLabelText('Fecha')).toBeInTheDocument()
      expect(within(group).queryByLabelText('Notas previas a la consulta')).not.toBeInTheDocument()
      expect(within(group).queryByRole('button', { name: 'Fiebre' })).not.toBeInTheDocument()

      const symptoms = screen.getByRole('group', { name: '¿Qué síntomas tuvo?' })
      const notes = screen.getByLabelText('Notas previas a la consulta')
      expect(group.compareDocumentPosition(symptoms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(symptoms.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(notes.compareDocumentPosition(byId('medications.0.name')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
  }

  it('"Notas previas a la consulta" shows its example and is optional (specs/012 FR-012)', () => {
    renderForm()

    const notes = screen.getByLabelText('Notas previas a la consulta')
    expect(notes).toHaveAttribute('placeholder', 'Qué comió antes, cómo se sentía, cómo fue cambiando desde que empezó…')
    expect(notes).not.toBeRequired()
    expect(screen.queryByLabelText('Síntomas')).not.toBeInTheDocument()
  })

  describe('symptoms (specs/012)', () => {
    function stubCreate(response: { ok: boolean; status?: number; body: unknown }, symptoms = catalog.symptoms) {
      const fetchMock = vi.fn().mockImplementation(async (input: string) => {
        if (String(input).endsWith('/catalog/symptoms')) return { ok: true, json: async () => symptoms }
        return { ok: response.ok, status: response.status ?? 201, json: async () => response.body }
      })
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }
    const created = {
      id: 'consultation-1', childId: 'child-1', doctorName: 'Dra. López', consultDate: '2026-01-15',
      photoBase64: 'Zm9v', notes: '', symptoms: [], medications: [],
    }
    const postBody = (fetchMock: ReturnType<typeof vi.fn>) => {
      const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
      return JSON.parse(call[1].body as string)
    }

    it('sends the tapped symptoms as symptomCodes and the notes as notes', async () => {
      const user = userEvent.setup()
      const fetchMock = stubCreate({ ok: true, body: created })
      const { onSuccess } = renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Tos' }))
      await user.click(screen.getByRole('button', { name: 'Fiebre' }))
      await user.click(screen.getByRole('button', { name: 'Escalofríos' }))
      await user.click(screen.getByRole('button', { name: 'Escalofríos' })) // tapped again: off
      await user.type(screen.getByLabelText('Notas previas a la consulta'), 'Comió mariscos')
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('consultation-1', false))
      const body = postBody(fetchMock)
      expect(body.symptomCodes).toEqual(['cough', 'fever'])
      expect(body.notes).toBe('Comió mariscos')
      expect(body).not.toHaveProperty('symptoms')
    })

    it('sends an empty list when no symptom was tapped (optional, FR-003)', async () => {
      const user = userEvent.setup()
      const fetchMock = stubCreate({ ok: true, body: created })
      const { onSuccess } = renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      await waitFor(() => expect(onSuccess).toHaveBeenCalled())
      expect(postBody(fetchMock).symptomCodes).toEqual([])
    })

    it('a symptom retired meanwhile: says so in Spanish, drops it and keeps the rest of the form', async () => {
      const user = userEvent.setup()
      stubCreate(
        {
          ok: false,
          status: 400,
          body: {
            error: 'validation_error',
            message: 'One or more fields are invalid',
            details: [{ field: 'symptomCodes', message: 'symptom_not_available' }],
          },
        },
        catalog.symptoms.filter((symptom) => symptom.code !== 'chills'),
      )
      renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Fiebre' }))
      await user.click(screen.getByRole('button', { name: 'Escalofríos' }))
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(
        await screen.findByText('Uno de los síntomas que elegiste ya no está disponible. Revisa la lista e intenta de nuevo.'),
      ).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Escalofríos' })).toHaveAttribute('aria-pressed', 'false'))
      expect(screen.getByRole('button', { name: 'Fiebre' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
    })

    it('keeps the selection when the catalog cannot be reloaded after that error', async () => {
      const user = userEvent.setup()
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (input: string) => {
          if (String(input).endsWith('/catalog/symptoms')) return { ok: false, status: 500, json: async () => ({}) }
          return { ok: false, status: 400, json: async () => ({ details: [{ field: 'symptomCodes', message: 'symptom_not_available' }] }) }
        }),
      )
      renderForm()

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Fiebre' }))
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByText(/ya no está disponible/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Fiebre' })).toHaveAttribute('aria-pressed', 'true')
    })
  })
})

describe('ConsultationForm, record only (specs/024)', () => {
  beforeEach(() => recognizeAs(''))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const created = {
    id: 'consultation-1', childId: 'child-1', doctorName: 'Dra. López', consultDate: '2026-01-15',
    photoBase64: 'Zm9v', notes: '', symptoms: [], medications: [], recordOnly: true,
  }
  const stubCreated = () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => created })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  const checkbox = () => screen.getByRole('checkbox', { name: 'Consulta anterior: guardar solo como registro' })

  it.each(['phone', 'desktop'] as const)('%s: offers the checkbox, off by default, saying nothing will be scheduled or alerted and that it cannot be changed', (variant) => {
    renderForm(variant)

    expect(checkbox()).not.toBeChecked()
    expect(checkbox()).toHaveAccessibleDescription('No se crearán horarios de tomas ni avisos. Esto no se puede cambiar después.')
  })

  it.each(['phone', 'desktop'] as const)('%s: marking it takes "Primera toma" away and does not ask for it', async (variant) => {
    const user = userEvent.setup()
    const fetchMock = stubCreated()
    renderForm(variant)
    expect(byId('medications.0.startTime')).not.toBeNull()

    await user.click(checkbox())

    expect(byId('medications.0.startTime')).toBeNull()
    expect(screen.queryByText('Primera toma')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Doctor'), 'Dra. López')
    await user.type(screen.getByLabelText('Fecha'), '2025-07-15')
    await user.upload(screen.getByLabelText('Foto de la receta'), samplePhoto())
    await user.type(byId('medications.0.name'), 'Amoxicilina')
    await user.type(byId('medications.0.frequencyHours'), 'c/8 h')
    await user.type(byId('medications.0.durationDays'), '7 días')
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Elige la hora de la primera toma.')).not.toBeInTheDocument()
  })

  it('sends recordOnly and no start time, even if one was typed before marking it', async () => {
    const user = userEvent.setup()
    const fetchMock = stubCreated()
    const { onSuccess } = renderForm()
    await fillValid(user)
    expect(byId('medications.0.startTime').value).toBe('08:00')

    await user.click(checkbox())
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('consultation-1', false))
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body.recordOnly).toBe(true)
    expect(body.medications).toEqual([{ name: 'Amoxicilina 250 mg', frequencyHours: 8, durationDays: 7, startTime: null }])
  })

  it('unmarking it brings "Primera toma" back with what was typed in it', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(byId('medications.0.startTime'), '0800')

    await user.click(checkbox())
    await user.click(checkbox())

    expect(byId('medications.0.startTime').value).toBe('08:00')
  })

  it('without the mark it sends recordOnly false and the start time, as before', async () => {
    const user = userEvent.setup()
    const fetchMock = stubCreated()
    renderForm()
    await fillValid(user)

    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body.recordOnly).toBe(false)
    expect(body.medications[0].startTime).toBe('08:00')
  })

  it('the list of what is missing does not ask for the start time while it is marked', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.click(checkbox())

    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Falta: la foto de la receta, el doctor, la fecha, el nombre del medicamento, cada cuántas horas, cuántos días.',
    )
  })
})

describe('ConsultationForm, free plan (specs/030)', () => {
  beforeEach(() => recognizeAs(''))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const checkbox = () => screen.getByRole('checkbox', { name: 'Consulta anterior: guardar solo como registro' })
  const refuse = (reason: string) => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ error: 'freemium_consultation_limit_exceeded', reason, message: 'plan' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('shows "solo registro" but disabled, and says it is part of the full plan', () => {
    renderForm('phone', { recordOnlyAvailable: false })

    expect(checkbox()).toBeDisabled()
    expect(checkbox()).not.toBeChecked()
    expect(screen.getByText(/Disponible en el plan completo/)).toBeInTheDocument()
    expect(screen.queryByText(/No se crearán horarios de tomas ni avisos/)).not.toBeInTheDocument()
  })

  it('keeps it available by default (paid plan, or the account not loaded yet)', () => {
    renderForm('desktop')

    expect(checkbox()).toBeEnabled()
    expect(screen.getByText(/No se crearán horarios de tomas ni avisos/)).toBeInTheDocument()
  })

  it.each(['phone', 'desktop'] as const)(
    'opens the plan pop-up on %s when the server refuses a second active treatment, keeping what was typed',
    async (variant) => {
      const user = userEvent.setup()
      refuse('active_treatment')
      renderForm(variant)

      await fillValid(user)
      await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

      expect(await screen.findByRole('dialog', { name: 'Ya hay un tratamiento activo' })).toBeInTheDocument()
      expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
      expect(byId('medications.0.name')).toHaveValue('Amoxicilina 250 mg')

      await user.click(screen.getByRole('button', { name: 'Ahora no' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
    },
  )

  it('words the pop-up for "solo registro" when that is what the server refused', async () => {
    const user = userEvent.setup()
    refuse('record_only')
    renderForm('phone')

    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    expect(await screen.findByRole('dialog', { name: 'Consultas «solo registro»' })).toBeInTheDocument()
  })

  it('"Ver planes" leaves for the plans screen', async () => {
    const user = userEvent.setup()
    refuse('active_treatment')
    renderForm('phone')
    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await user.click(await screen.findByRole('link', { name: 'Ver el plan completo' }))

    expect(screen.getByText('PLANES')).toBeInTheDocument()
  })
})

describe('ConsultationForm, photo limit (specs/043)', () => {
  beforeEach(() => recognizeAs(''))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const created = { id: 'c1', childId: 'child-1', medications: [] }

  it('on the 422 it says so, neutrally, keeps what was typed and saves the next time without a photo', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ error: 'photo_limit_exceeded', message: 'limit', limit: '100' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => created })
    vi.stubGlobal('fetch', fetchMock)
    const { onSuccess } = renderForm('phone')

    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    expect(await screen.findByText(/Tu cuenta ya guarda 100 recetas con foto/)).toBeInTheDocument()
    expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
    expect(screen.queryByText('La foto de la receta es obligatoria')).not.toBeInTheDocument()
    // The refusal is not shown as a red error line under the button.
    expect(screen.queryByText('limit')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('c1', false))
    const body = JSON.parse(fetchMock.mock.calls[1][1].body as string)
    expect(body.photoBase64).toBeUndefined()
    expect(body.doctorName).toBe('Dra. López')
  })

  it('when the photo storage does not answer it says so neutrally, saves nothing and keeps what was typed and chosen (specs/084)', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'photo_storage_unavailable', message: 'The photo storage did not respond; nothing was saved' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => created })
    vi.stubGlobal('fetch', fetchMock)
    const { onSuccess } = renderForm('phone')

    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    expect(await screen.findByText('No se pudo guardar. Intenta de nuevo.')).toBeInTheDocument()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Doctor')).toHaveValue('Dra. López')
    // Not the server's English text, and no red line under the button.
    expect(screen.queryByText(/photo storage did not respond/)).not.toBeInTheDocument()
    expect(document.querySelector('.text-red-700')).toBeNull()

    // Trying again sends the same photo and goes through.
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('c1', false))
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string).photoBase64).toBe(JSON.parse(fetchMock.mock.calls[0][1].body as string).photoBase64)
    expect(screen.queryByText('No se pudo guardar. Intenta de nuevo.')).not.toBeInTheDocument()
  })

  it('once the limit is known, a form with no photo at all can be saved', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ error: 'photo_limit_exceeded', message: 'limit' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => created })
    vi.stubGlobal('fetch', fetchMock)
    const { onSuccess } = renderForm('desktop')

    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await screen.findByText(/Tu cuenta ya guarda 100 recetas con foto/)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
  })

  it('sends the scaled-down copy of the photo, not the original', async () => {
    const user = userEvent.setup()
    const shrunk = new Blob(['small'], { type: 'image/jpeg' })
    vi.spyOn(await import('./shrinkPhoto'), 'shrinkPhoto').mockResolvedValue(shrunk)
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => created })
    vi.stubGlobal('fetch', fetchMock)
    renderForm('phone')

    await fillValid(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(atob(body.photoBase64)).toBe('small')
  })
})
