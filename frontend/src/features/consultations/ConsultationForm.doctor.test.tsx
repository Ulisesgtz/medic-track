import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConsultationForm } from './ConsultationForm'
import { account, doctor } from '../doctors/doctors.test-utils'
import tesseract from 'tesseract.js'

vi.mock('tesseract.js', () => ({
  default: { recognize: vi.fn().mockResolvedValue({ data: { text: '' } }) },
}))
vi.mock('../../shared/catalog/useCatalog', () => ({
  SYMPTOMS_QUERY_KEY: ['catalog', 'symptoms'],
  useSymptoms: () => ({ data: [], isPending: false, isError: false }),
}))

// specs/099: the «Doctor» field of the consultation form suggests the family's directory and sends the chosen doctor's id.

function renderForm(doctors = [doctor()]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['accounts', 'me'], account())
  const onSuccess = vi.fn()
  const fetchMock = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
    if (String(input).endsWith('/accounts/a1/doctors')) return { ok: true, status: 200, json: async () => ({ doctors, canEdit: true }) }
    if (init?.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 'consultation-1', medications: [] }) }
    return { ok: false, status: 404, json: async () => ({}) }
  })
  vi.stubGlobal('fetch', fetchMock)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/nueva']}>
        <Routes>
          <Route path="/nueva" element={<ConsultationForm childId="child-1" variant="phone" cancelTo="/hijo" onSuccess={onSuccess} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onSuccess, fetchMock }
}

async function fillRest(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Fecha'), '2026-01-15')
  await user.upload(screen.getByLabelText('Foto de la receta'), new File(['x'], 'receta.jpg', { type: 'image/jpeg' }))
  await user.type(document.getElementById('medications.0.name') as HTMLInputElement, 'Amoxicilina')
  await user.type(document.getElementById('medications.0.frequencyHours') as HTMLInputElement, 'c/8 h')
  await user.type(document.getElementById('medications.0.durationDays') as HTMLInputElement, '7 días')
  await user.type(document.getElementById('medications.0.startTime') as HTMLInputElement, '08:00')
}

const postBody = (fetchMock: ReturnType<typeof vi.fn>) => JSON.parse(String(fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')![1].body))

describe('ConsultationForm, the doctor of the directory (specs/099)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('choosing a suggestion sends its name and its id', async () => {
    const user = userEvent.setup()
    const { onSuccess, fetchMock } = renderForm()
    await user.type(screen.getByLabelText('Doctor'), 'Dra. Lau')
    await user.click(await screen.findByRole('option', { name: /Laura Méndez/ }))
    await fillRest(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(postBody(fetchMock)).toMatchObject({ doctorName: 'Dra. Laura Méndez', doctorId: 'd1' })
  })

  it('a name written by hand is still accepted and goes without an id', async () => {
    const user = userEvent.setup()
    const { onSuccess, fetchMock } = renderForm()
    await user.type(screen.getByLabelText('Doctor'), 'Dr. Escrito a mano')
    await fillRest(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(postBody(fetchMock)).toMatchObject({ doctorName: 'Dr. Escrito a mano', doctorId: null })
  })

  it('changing a chosen doctor goes back to the text and the link is dropped', async () => {
    const user = userEvent.setup()
    const { onSuccess, fetchMock } = renderForm()
    await user.type(screen.getByLabelText('Doctor'), 'Dra. Lau')
    await user.click(await screen.findByRole('option', { name: /Laura Méndez/ }))
    await user.click(screen.getByRole('button', { name: /Cambiar doctor/ }))
    await fillRest(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(postBody(fetchMock)).toMatchObject({ doctorName: 'Dra. Laura Méndez', doctorId: null })
  })

  it('a doctor chosen from the directory is the parent own: a new photo does not clear its name, even if the photo had written the same text', async () => {
    vi.mocked(tesseract.recognize).mockResolvedValueOnce({ data: { text: 'Dr. Laura Méndez' } } as never)
    vi.mocked(tesseract.recognize).mockResolvedValueOnce({ data: { text: 'texto sin datos' } } as never)
    const user = userEvent.setup()
    renderForm([doctor({ name: 'Laura Méndez' })])
    const photo = screen.getByLabelText('Foto de la receta')
    await user.upload(photo, new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(screen.getByLabelText('Doctor')).toHaveValue('Laura Méndez'))
    await user.type(screen.getByLabelText('Doctor'), 'x{Backspace}')
    await user.click(await screen.findByRole('option', { name: /Laura Méndez/ }))
    await user.upload(photo, new File(['y'], 'b.jpg', { type: 'image/jpeg' }))
    await screen.findByText('Listo')
    expect(screen.getByRole('group', { name: 'Doctor elegido' })).toHaveTextContent('Laura Méndez')
  })

  it('without a doctor the form still asks for it', async () => {
    const user = userEvent.setup()
    const { onSuccess } = renderForm()
    await fillRest(user)
    await user.click(screen.getByRole('button', { name: 'Guardar consulta' }))
    expect(await screen.findByText('El nombre del doctor es obligatorio')).toBeInTheDocument()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
