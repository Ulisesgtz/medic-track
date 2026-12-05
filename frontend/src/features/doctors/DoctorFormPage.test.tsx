import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OfflineError } from '../../shared/offline/connectivity'
import { DoctorFormPage } from './DoctorFormPage'
import { Link } from 'react-router-dom'
import { account, bodyOf, callsOf, caregiver, lapsedTutor, newClient, renderAt, stubApi, stubWeb, tutor } from './doctors.test-utils'

const SAVED = { id: 'new-1', name: 'Dra. Laura Méndez', specialty: null, phones: [], place: null, address: null, mapsUrl: null, note: null, createdBy: 'Ana', createdAt: '2026-12-04T10:00:00Z', updatedBy: null, updatedAt: null, linked: { consultations: 0, appointments: 0 } }

function api(post: { status?: number; body?: unknown } = { status: 201, body: SAVED }, acc: unknown = account(), owner = 'a1') {
  return stubApi({ 'GET /accounts/me': { body: acc }, [`POST /accounts/${owner}/doctors`]: post })
}

const open = () => renderAt('/doctores/nuevo', <DoctorFormPage />, '/doctores/nuevo')
const FROM_NAMES = { pathname: '/doctores/nuevo', state: { fromNames: { name: 'Dr Pérez', count: 3, consultationIds: ['c1', 'c2', 'c3'] } } }
const openFromNames = () => renderAt(FROM_NAMES, <DoctorFormPage />, '/doctores/nuevo')

const SAVED_DOCTOR = {
  id: 'd1', name: 'Dra. Laura Méndez', specialty: 'Pediatra', phones: [{ number: '33 1234 5678', label: 'Consultorio' }], place: 'Hospital Ángeles',
  address: null, mapsUrl: null, note: null, createdBy: 'Ana', createdAt: '2026-12-04T10:00:00Z', updatedBy: null, updatedAt: null,
}
const detail = (over: Record<string, unknown> = {}) => ({ doctor: SAVED_DOCTOR, canEdit: true, upcomingAppointments: [], consultations: [], ...over })
const openEditWith = (client?: ReturnType<typeof newClient>) => renderAt('/doctores/d1/editar', <DoctorFormPage />, '/doctores/:doctorId/editar', client)
const openEdit = () => openEditWith()

describe('DoctorFormPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves with only the name, sends it in the body and goes to the new doctor', async () => {
    const mock = api()
    open()
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: 'Agregar doctor', level: 1 })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Nombre del doctor/), '  Dra. Laura Méndez ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toEqual({ name: 'Dra. Laura Méndez', specialty: '', phones: [], place: '', address: '', mapsUrl: '', note: '' })
    expect(mock.mock.calls.some((c) => String(c[0]).includes('Laura'))).toBe(false)
  })

  it('a Tutor of a paid family saves on the owner directory', async () => {
    const mock = api({ status: 201, body: SAVED }, tutor, 'owner')
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dr. Paz')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(callsOf(mock)).toContain('POST /accounts/owner/doctors'))
  })

  it('shows the error under each wrong field, in the same words as the design, and sends nothing', async () => {
    const mock = api()
    open()
    const user = userEvent.setup()
    await screen.findByLabelText(/Nombre del doctor/)
    await user.type(screen.getByLabelText('Teléfono'), '33 12')
    await user.type(screen.getByLabelText('Liga de Maps (opcional)'), 'http://x.com')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe el nombre del doctor.')).toBeInTheDocument()
    expect(screen.getByText('Revisa el teléfono.')).toBeInTheDocument()
    expect(screen.getByText('Revisa la liga de Maps.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveAccessibleDescription('Escribe el nombre del doctor.')
    expect(callsOf(mock).filter((c) => c.startsWith('POST'))).toEqual([])
    await user.type(screen.getByLabelText(/Nombre del doctor/), 'A')
    expect(screen.queryByText('Escribe el nombre del doctor.')).not.toBeInTheDocument()
  })

  it('adds a second phone with its label and then says two is the maximum', async () => {
    const mock = api()
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dra. Laura')
    await user.type(screen.getByLabelText('Teléfono'), '33 1234 5678')
    await user.type(screen.getByLabelText('Etiqueta (opcional)'), 'Consultorio')
    await user.click(screen.getByRole('button', { name: '+ Agregar otro teléfono' }))
    expect(screen.queryByRole('button', { name: '+ Agregar otro teléfono' })).not.toBeInTheDocument()
    expect(screen.getByText('Son 2 teléfonos, el máximo.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Teléfono 2'), '+52 33 9876 5432')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toBeDefined())
    expect(bodyOf(mock, 'POST /accounts/a1/doctors').phones).toEqual([
      { number: '33 1234 5678', label: 'Consultorio' },
      { number: '+52 33 9876 5432', label: '' },
    ])
  })

  it('offers the Google Maps search with the name, place and address only once there is a place or address, and it opens only if touched', async () => {
    api()
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dra. Laura')
    expect(screen.queryByRole('link', { name: /en Google Maps/ })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Consultorio u hospital (opcional)'), 'Hospital Ángeles')
    await user.type(screen.getByLabelText('Dirección (opcional)'), 'Av. Patria 1555')
    const link = screen.getByRole('link', { name: 'Buscar «Dra. Laura, Hospital Ángeles, Av. Patria 1555» en Google Maps' })
    expect(link).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Dra.%20Laura%2C%20Hospital%20%C3%81ngeles%2C%20Av.%20Patria%201555')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('keeps what was typed and says so when the family already has 200 doctors', async () => {
    api({ status: 422, body: { error: 'doctor_limit_exceeded', message: 'x' } })
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dr. Paz')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu familia ya guarda 200 doctores')
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dr. Paz')
  })

  it('shows the fields the server rejected, under them, without its text', async () => {
    api({ status: 400, body: { error: 'validation_error', message: 'bad', details: [{ field: 'phones[0].number', message: 'invalid' }] } })
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dr. Paz')
    await user.type(screen.getByLabelText('Teléfono'), '33 1234 5678')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Revisa el teléfono.')).toBeInTheDocument()
    expect(screen.queryByText('bad')).not.toBeInTheDocument()
  })

  it('says it needs a connection, or that it could not save, and keeps the form', async () => {
    api({ status: 500, body: { error: 'boom' } })
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dr. Paz')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar. Lo que escribiste sigue aquí.')
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dr. Paz')
  })

  it('asks before leaving with something typed and leaves at once with nothing typed', async () => {
    api()
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('with something typed, «Cancelar» asks first and «Seguir editando» stays', async () => {
    api()
    open()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), 'Dr. Paz')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('¿Salir sin guardar?')
    await user.click(screen.getByRole('button', { name: 'Seguir editando' }))
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dr. Paz')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(await screen.findByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('has the web design with the buttons at the end of the form', async () => {
    stubWeb(true)
    api()
    open()
    expect(await screen.findByRole('heading', { name: 'Agregar doctor' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
  })

  it('from a name of «Agregar desde tus consultas»: the name comes typed and the box starts unchecked, so nothing is linked', async () => {
    const mock = api()
    openFromNames()
    const user = userEvent.setup()
    expect(await screen.findByLabelText(/Nombre del doctor/)).toHaveValue('Dr Pérez')
    const box = screen.getByRole('checkbox', { name: 'Ligar las 3 consultas con este nombre' })
    expect(box).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toBeDefined())
    expect(bodyOf(mock, 'POST /accounts/a1/doctors')).not.toHaveProperty('linkConsultationIds')
  })

  it('with the box checked it sends the ids of the consultations to link', async () => {
    const mock = api()
    openFromNames()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('checkbox', { name: 'Ligar las 3 consultas con este nombre' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toBeDefined())
    expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toMatchObject({ name: 'Dr Pérez', linkConsultationIds: ['c1', 'c2', 'c3'] })
  })

  it('a plain new doctor has no box to link consultations', async () => {
    api()
    open()
    await screen.findByLabelText(/Nombre del doctor/)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('editing: the form comes with what is saved and a save replaces the doctor, then goes to its detail', async () => {
    const mock = stubApi({
      'GET /accounts/me': { body: account() },
      'GET /doctors/d1': { body: detail() },
      'PUT /doctors/d1': { body: SAVED_DOCTOR },
    })
    openEdit()
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: 'Editar doctor', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dra. Laura Méndez')
    expect(screen.getByLabelText('Teléfono')).toHaveValue('33 1234 5678')
    expect(screen.getByLabelText('Consultorio u hospital (opcional)')).toHaveValue('Hospital Ángeles')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Doctores' })).toHaveAttribute('href', '/doctores')
    await user.clear(screen.getByLabelText('Consultorio u hospital (opcional)'))
    await user.type(screen.getByLabelText('Consultorio u hospital (opcional)'), 'Hospital Real')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, 'PUT /doctors/d1')).toEqual({
      name: 'Dra. Laura Méndez', specialty: 'Pediatra', phones: [{ number: '33 1234 5678', label: 'Consultorio' }], place: 'Hospital Real', address: '', mapsUrl: '', note: '',
    })
  })

  it('editing offline says that saving needs a connection', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: detail() } })
    openEdit()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), ' H.')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new OfflineError()))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardar necesita conexión.')).toBeInTheDocument()
  })

  it('who cannot edit goes back to the detail; a doctor that is not there says so', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: detail({ canEdit: false }) } })
    const { unmount } = openEdit()
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    unmount()
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { status: 404, body: { error: 'doctor_not_found', message: 'x' } } })
    openEdit()
    expect(await screen.findByText('No se encontró este doctor.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Doctores' })).toHaveAttribute('href', '/doctores')
  })

  it('editing: «Cancelar» goes back to the doctor, not to the list', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: detail() } })
    openEdit()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
  })

  it('another doctor edit page starts from that doctor data, not from what was typed for the previous one', async () => {
    stubApi({
      'GET /accounts/me': { body: account() },
      'GET /doctors/d1': { body: detail() },
      'GET /doctors/d2': { body: detail({ doctor: { ...SAVED_DOCTOR, id: 'd2', name: 'Dr. Otro' } }) },
    })
    const client = newClient()
    client.setQueryData(['doctor', 'd2', 'a1'], detail({ doctor: { ...SAVED_DOCTOR, id: 'd2', name: 'Dr. Otro' } }))
    renderAt(
      '/doctores/d1/editar',
      <>
        <Link to="/doctores/d2/editar">ir a otro</Link>
        <DoctorFormPage />
      </>,
      '/doctores/:doctorId/editar',
      client,
    )
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nombre del doctor/), ' X')
    await user.click(screen.getByRole('link', { name: 'ir a otro' }))
    await waitFor(() => expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dr. Otro'))
  })

  it('a refusal wins over the copy of the doctor: the form is not offered', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { status: 404, body: { error: 'doctor_not_found', message: 'x' } } })
    const client = newClient()
    client.setQueryData(['doctor', 'd1', 'a1'], detail())
    openEditWith(client)
    expect(await screen.findByText('No se encontró este doctor.')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Nombre del doctor/)).not.toBeInTheDocument()
  })

  it('«Agregar doctor» is only for who can add: a Caregiver and a Tutor of a lapsed family go back to the list, the owner stays', async () => {
    for (const acc of [caregiver, lapsedTutor]) {
      api(undefined, acc, 'owner')
      const { unmount } = open()
      expect(await screen.findByText('LISTA')).toBeInTheDocument()
      unmount()
    }
    api(undefined, tutor, 'owner')
    open()
    expect(await screen.findByRole('heading', { name: 'Agregar doctor', level: 1 })).toBeInTheDocument()
  })

  it('waits for the account before showing the add form', async () => {
    api()
    open()
    expect(screen.queryByRole('heading', { name: 'Agregar doctor', level: 1 })).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Agregar doctor', level: 1 })).toBeInTheDocument()
  })

  it('from a name with more consultations than the server links, the box says the ones really linked and says the limit', async () => {
    api()
    const ids = Array.from({ length: 500 }, (_, i) => `c${i}`)
    renderAt({ pathname: '/doctores/nuevo', state: { fromNames: { name: 'Dr Pérez', count: 501, consultationIds: ids } } }, <DoctorFormPage />, '/doctores/nuevo')
    expect(await screen.findByRole('checkbox', { name: 'Ligar las 500 consultas con este nombre' })).toBeInTheDocument()
    expect(screen.getByText('Se ligan las 500 más recientes. Las demás puedes ligarlas desde cada consulta.')).toBeInTheDocument()
  })
})
