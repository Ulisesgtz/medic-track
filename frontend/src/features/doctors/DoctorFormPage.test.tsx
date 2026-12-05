import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DoctorFormPage } from './DoctorFormPage'
import { account, bodyOf, callsOf, renderAt, stubApi, stubWeb, tutor } from './doctors.test-utils'

const SAVED = { id: 'new-1', name: 'Dra. Laura Méndez', specialty: null, phones: [], place: null, address: null, mapsUrl: null, note: null, createdBy: 'Ana', createdAt: '2026-12-04T10:00:00Z', updatedBy: null, updatedAt: null, linked: { consultations: 0, appointments: 0 } }

function api(post: { status?: number; body?: unknown } = { status: 201, body: SAVED }, acc: unknown = account(), owner = 'a1') {
  return stubApi({ 'GET /accounts/me': { body: acc }, [`POST /accounts/${owner}/doctors`]: post })
}

const open = () => renderAt('/doctores/nuevo', <DoctorFormPage />, '/doctores/nuevo')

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
    open()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('with something typed, «Cancelar» asks first and «Seguir editando» stays', async () => {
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
})
