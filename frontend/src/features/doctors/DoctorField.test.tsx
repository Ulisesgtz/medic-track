import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { hasUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { DoctorField } from './DoctorField'
import { account, bodyOf, caregiver, doctor, stubApi, stubWeb, tutor } from './doctors.test-utils'

const LAURA = doctor()
const SOFIA = doctor({ id: 'd2', name: 'Dra. Sofía Ruiz', specialty: 'Alergóloga' })
const SAVED = { ...doctor({ id: 'd9', name: 'Dr. Ernesto Vela', specialty: 'Cardiólogo' }), linked: { consultations: 0, appointments: 0 } }

function Harness({ start = '', startId = null, spy }: { start?: string; startId?: string | null; spy?: (n: string, id: string | null) => void }) {
  const [name, setName] = useState(start)
  const [id, setId] = useState<string | null>(startId)
  return (
    <>
      <label htmlFor="doctorName">Doctor</label>
      <DoctorField
        id="doctorName"
        name={name}
        doctorId={id}
        onChange={(n, i) => {
          setName(n)
          setId(i)
          spy?.(n, i)
        }}
        inputClassName="field"
        where="esta consulta"
      />
      <output aria-label="estado">{`${name}|${id}`}</output>
    </>
  )
}

/** The account is already in the cache, as it is when a screen is open (the field never asks for it). */
function open(who: unknown, props: Parameters<typeof Harness>[0] = {}, routes: Parameters<typeof stubApi>[0] = {}) {
  const mock = stubApi({ 'GET /accounts/a1/doctors': { body: { doctors: [LAURA, SOFIA], canEdit: true } }, 'GET /accounts/owner/doctors': { body: { doctors: [LAURA, SOFIA], canEdit: false } }, ...routes })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['accounts', 'me'], who)
  render(
    <QueryClientProvider client={client}>
      <Harness {...props} />
    </QueryClientProvider>,
  )
  return mock
}

describe('DoctorField', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('suggests the directory by name or specialty while typing and chooses one with Enter', async () => {
    const spy = vi.fn()
    open(account(), { spy })
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Doctor' }), 'Dra')
    expect(await screen.findAllByRole('option')).toHaveLength(2)
    await user.keyboard('{Enter}')
    expect(spy).toHaveBeenLastCalledWith('Dra. Laura Méndez', 'd1')
    expect(screen.getByRole('group', { name: 'Doctor elegido' })).toHaveTextContent('Pediatra')
  })

  it('finds by specialty without accents and typing again after choosing is not possible until «Cambiar»', async () => {
    open(account())
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox'), 'alergologa')
    await user.click(await screen.findByRole('option', { name: /Sofía Ruiz/ }))
    await user.click(screen.getByRole('button', { name: 'Cambiar doctor, ahora Dra. Sofía Ruiz' }))
    const input = screen.getByRole('combobox')
    expect(input).toHaveValue('Dra. Sofía Ruiz')
    expect(screen.getByLabelText('estado')).toHaveTextContent('Dra. Sofía Ruiz|null')
  })

  it('what is written stays as written: a doctor that is not in the directory is no link', async () => {
    const spy = vi.fn()
    open(account(), { spy })
    await userEvent.setup().type(screen.getByRole('combobox'), 'Dr. Escrito')
    expect(spy).toHaveBeenLastCalledWith('Dr. Escrito', null)
  })

  it('a name that is not there says so and offers «Guardar en el directorio» only to who can add', async () => {
    open(account(), { start: 'Dr. Ernesto Vela' })
    expect(await screen.findByText('«Dr. Ernesto Vela» no está en tu directorio. Se guardará escrito así en esta consulta.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar en el directorio' })).toBeInTheDocument()
  })

  it('a Caregiver and a Tutor of a family that stopped paying get the text field and nothing to save', async () => {
    open(caregiver, { start: 'Dr. Ernesto Vela' })
    await waitFor(() => expect(screen.getByRole('combobox')).toBeInTheDocument())
    expect(screen.queryByText(/no está en tu directorio/)).not.toBeInTheDocument()
  })

  it('«Guardar en el directorio» creates the doctor, leaves it chosen and keeps the screen as it was', async () => {
    stubWeb(false)
    const mock = open(account(), { start: 'Dr. Ernesto Vela' }, { 'POST /accounts/a1/doctors': { status: 201, body: SAVED } })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el directorio' }))
    const dialog = await screen.findByRole('dialog', { name: 'Guardar en el directorio' })
    expect(screen.getByLabelText(/Nombre del doctor/)).toHaveValue('Dr. Ernesto Vela')
    await user.type(screen.getByLabelText(/Especialidad/), 'Cardiólogo')
    await user.type(screen.getByLabelText(/Teléfono/), '33 1234 5678')
    expect(dialog).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByLabelText('estado')).toHaveTextContent('Dr. Ernesto Vela|d9'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toMatchObject({ name: 'Dr. Ernesto Vela', specialty: 'Cardiólogo', phones: [{ number: '33 1234 5678', label: '' }] })
  })

  it('«Ahora no» and Escape go back with the written name untouched', async () => {
    open(account(), { start: 'Dr. Ernesto Vela' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el directorio' }))
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('estado')).toHaveTextContent('Dr. Ernesto Vela|null')
    await user.click(screen.getByRole('button', { name: 'Guardar en el directorio' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('the dialog asks for the name and the phone like the form of the directory, and says it when the server refuses', async () => {
    const mock = open(tutor, { start: 'Dr. X' }, { 'POST /accounts/owner/doctors': { status: 422, body: { error: 'doctor_limit_exceeded', message: 'x' } }, 'GET /accounts/owner/doctors': { body: { doctors: [], canEdit: true } } })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el directorio' }))
    await user.clear(screen.getByLabelText(/Nombre del doctor/))
    await user.type(screen.getByLabelText(/Teléfono/), '12')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe el nombre del doctor.')).toBeInTheDocument()
    expect(screen.getByText('Revisa el teléfono.')).toBeInTheDocument()
    expect(mock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false)
    await user.type(screen.getByLabelText(/Nombre del doctor/), 'Dr. X')
    await user.clear(screen.getByLabelText(/Teléfono/))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/200 doctores/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('tells two doctors of the same name apart by their office', async () => {
    const A = doctor({ id: 'g1', name: 'Dr. García', specialty: null, place: 'Hospital Real' })
    const B = doctor({ id: 'g2', name: 'Dr. García', specialty: null, place: 'Clínica Sur' })
    const SPEC = doctor({ id: 'g3', name: 'Dr. García Ruiz', specialty: 'Pediatra', place: 'Hospital Real' })
    open(account(), {}, { 'GET /accounts/a1/doctors': { body: { doctors: [A, B, SPEC], canEdit: true } } })
    await userEvent.setup().type(screen.getByRole('combobox', { name: 'Doctor' }), 'García')
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent).sort()).toEqual(['Dr. García RuizPediatra · Hospital Real', 'Dr. GarcíaClínica Sur', 'Dr. GarcíaHospital Real'])
  })

  it('after saving to the directory the focus goes to «Cambiar» of the chosen doctor', async () => {
    open(account(), { start: 'Dr. Ernesto Vela' }, { 'POST /accounts/a1/doctors': { status: 201, body: SAVED } })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el directorio' }))
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    const change = await screen.findByRole('button', { name: /Cambiar/ })
    await waitFor(() => expect(change).toHaveFocus())
  })

  it('the dialog counts as unsaved work only once something is changed (the prefilled name does not)', async () => {
    open(account(), { start: 'Dr. Ernesto Vela' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el directorio' }))
    expect(hasUnsavedWork()).toBe(false)
    await user.type(screen.getByLabelText(/Especialidad/), 'C')
    expect(hasUnsavedWork()).toBe(true)
    await user.clear(screen.getByLabelText(/Especialidad/))
    expect(hasUnsavedWork()).toBe(false)
    await user.type(screen.getByLabelText(/Nombre del doctor/), 'x')
    expect(hasUnsavedWork()).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(hasUnsavedWork()).toBe(false)
  })

  it('a doctor chosen before shows as a pill even before the directory answers', () => {
    open(account(), { start: 'Dra. Laura Méndez', startId: 'd1' })
    expect(screen.getByRole('group', { name: 'Doctor elegido' })).toHaveTextContent('Dra. Laura Méndez')
  })
})
