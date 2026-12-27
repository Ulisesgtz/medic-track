import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DoctorsPage } from './DoctorsPage'
import { account, caregiver, doctor, lapsedTutor, newClient, renderAt, stubApi, stubWeb, tutor } from './doctors.test-utils'

const FOUR = [
  doctor({ id: 'd1', name: 'Dr. Andrés Paz', specialty: 'Otorrino', place: null, phones: [] }),
  doctor({ id: 'd2', name: 'Dra. Laura Méndez' }),
  doctor({ id: 'd3', name: 'Dr. Ricardo Salas', specialty: 'Dentista', place: null, phones: [{ number: '+52 (33) 1111-2222', label: null }] }),
  doctor({ id: 'd4', name: 'Dra. Sofía Ruiz', specialty: 'Alergóloga', place: null, phones: [] }),
]

function api(list: unknown, acc: unknown = account(), owner = 'a1', names: unknown[] = []) {
  return stubApi({
    'GET /accounts/me': { body: acc },
    [`GET /accounts/${owner}/doctors`]: { body: list },
    [`GET /accounts/${owner}/doctors/unlinked-names`]: { body: { names } },
  })
}

const SOME_NAMES = [
  { name: 'Dr Pérez', count: 3, lastDate: '2026-10-12', consultationIds: ['c1'] },
  { name: 'Dr. Perez', count: 1, lastDate: '2026-03-02', consultationIds: ['c2'] },
]

const manyDoctors = (n: number) =>
  Array.from({ length: n }, (_, i) => doctor({ id: `x${i}`, name: `Dr. Número ${String(i).padStart(2, '0')}`, specialty: i === 3 ? 'Cardiólogo' : 'Pediatra', place: null, phones: [] }))

describe('DoctorsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the doctors in the server order with the count, the detail links and «Llamar» only where there is a phone', async () => {
    api({ doctors: FOUR, canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('4 doctores')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Doctores', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Los doctores de tu familia, guardados una vez')).toBeInTheDocument()
    expect(screen.getByText('Pediatra · Hospital Ángeles')).toBeInTheDocument()
    const rows = screen
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
      .filter((h) => h?.startsWith('/doctores/d'))
    expect(rows).toEqual(['/doctores/d1', '/doctores/d2', '/doctores/d3', '/doctores/d4'])
    const calls = screen.getAllByRole('link', { name: /^Llamar a / })
    expect(calls.map((a) => a.getAttribute('href'))).toEqual(['tel:3312345678', 'tel:+523311112222'])
    expect(screen.getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveTextContent('Llamar')
    expect(screen.getByRole('link', { name: '+ Agregar doctor' })).toHaveAttribute('href', '/doctores/nuevo')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('has the web design: the specialty and the place are columns, with a dash when missing', async () => {
    stubWeb(true)
    api({ doctors: FOUR, canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('4 doctores')).toBeInTheDocument()
    expect(screen.getByText('Hospital Ángeles')).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(3)
    expect(screen.queryByText('Pediatra · Hospital Ángeles')).not.toBeInTheDocument()
  })

  it('on the web the whole row opens the detail and «Llamar» stays above it', async () => {
    stubWeb(true)
    api({ doctors: FOUR, canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    const name = await screen.findByRole('link', { name: 'Dra. Laura Méndez' })
    const call = screen.getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })
    expect(name).toHaveClass('after:absolute', 'after:inset-0')
    expect(name.parentElement).toHaveClass('relative')
    expect(call).toHaveClass('relative', 'z-10')
    expect(name).not.toContainElement(call)
  })

  it('empty: the only solid button goes inside the block and nowhere else', async () => {
    api({ doctors: [], canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText(/^Aún no hay doctores\./)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '+ Agregar doctor' })).toHaveLength(1)
    expect(screen.queryByText('0 doctores')).not.toBeInTheDocument()
  })

  it('searches by name or specialty without accents from nine doctors and keeps what was typed when nothing matches', async () => {
    api({ doctors: manyDoctors(9), canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('9 doctores')).toBeInTheDocument()
    const user = userEvent.setup()
    const box = screen.getByRole('searchbox', { name: 'Buscar por nombre o especialidad' })
    await user.type(box, 'CARDIOLOGO')
    expect(screen.getByText('1 doctor')).toBeInTheDocument()
    await user.clear(box)
    await user.type(box, 'numero 05')
    expect(screen.getByText('1 doctor')).toBeInTheDocument()
    await user.clear(box)
    await user.type(box, 'zzz')
    expect(screen.getByText('No hay doctores con «zzz»')).toBeInTheDocument()
    expect(screen.getByText('Busca por nombre o por especialidad, por ejemplo «Pediatra».')).toBeInTheDocument()
    expect(box).toHaveValue('zzz')
  })

  it('keeps the search while something is typed even if the list falls below nine', async () => {
    api({ doctors: manyDoctors(9), canEdit: true })
    const client = newClient()
    renderAt('/doctores', <DoctorsPage />, '/doctores', client)
    const box = await screen.findByRole('searchbox', { name: 'Buscar por nombre o especialidad' })
    await userEvent.setup().type(box, 'zzz')
    act(() => {
      client.setQueryData(['doctors', 'a1'], { doctors: manyDoctors(8), canEdit: true })
    })
    expect(await screen.findByText('No hay doctores con «zzz»')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar por nombre o especialidad' })).toHaveValue('zzz')
  })

  it('has no search with eight doctors', async () => {
    api({ doctors: manyDoctors(8), canEdit: true })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('8 doctores')).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it.each([
    ['a Caregiver', caregiver],
    ['a Tutor of a lapsed family', lapsedTutor],
  ])('%s sees and calls, with the note and no solid button', async (_who, acc) => {
    api({ doctors: FOUR, canEdit: false }, acc, 'owner')
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('4 doctores')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.')
    expect(screen.queryByRole('link', { name: '+ Agregar doctor' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^Llamar a / })).toHaveLength(2)
  })

  it('a Caregiver sees the note in the web design too, and a phone that cannot be dialed has no «Llamar»', async () => {
    stubWeb(true)
    api({ doctors: [doctor({ id: 'd9', phones: [{ number: 'abc', label: null }] })], canEdit: false }, caregiver, 'owner')
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('1 doctor')).toBeInTheDocument()
    expect(screen.getByRole('note')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Llamar a / })).not.toBeInTheDocument()
  })

  it('a Tutor of a paid family adds, on the owner directory', async () => {
    api({ doctors: FOUR, canEdit: true }, tutor, 'owner')
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByRole('link', { name: '+ Agregar doctor' })).toBeInTheDocument()
  })

  it('a Child-role member does not get the directory', async () => {
    const child = account({ family: { role: 'child', ownerAccountId: 'owner', ownerName: 'Ana', plan: 'paid', readOnly: false } })
    const mock = api({ doctors: FOUR, canEdit: false }, child, 'owner')
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText(/no incluye el directorio de doctores/)).toBeInTheDocument()
    expect(mock.mock.calls.some((c) => String(c[0]).includes('/doctors'))).toBe(false)
  })

  it('offers to retry when the list fails to load', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /accounts/a1/doctors': { status: 500, body: { error: 'boom' } } })
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText(/No pudimos cargar los doctores/)).toBeInTheDocument()
  })

  it('offers «Agregar desde tus consultas» with how many names, in the list and inside the empty block', async () => {
    api({ doctors: FOUR, canEdit: true }, account(), 'a1', SOME_NAMES)
    const { unmount } = renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByRole('link', { name: 'Agregar desde tus consultas · 2 nombres' })).toHaveAttribute('href', '/doctores/desde-consultas')
    unmount()
    api({ doctors: [], canEdit: true }, account(), 'a1', SOME_NAMES.slice(0, 1))
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByRole('link', { name: 'Agregar desde tus consultas · 1 nombre' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '+ Agregar doctor' })).toHaveLength(1)
  })

  it('has no link to the names when there are none, and who can only see never asks for them', async () => {
    api({ doctors: FOUR, canEdit: true })
    const { unmount } = renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('4 doctores')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Agregar desde tus consultas/ })).not.toBeInTheDocument()
    unmount()
    const mock = api({ doctors: FOUR, canEdit: false }, caregiver, 'owner', SOME_NAMES)
    renderAt('/doctores', <DoctorsPage />, '/doctores')
    expect(await screen.findByText('4 doctores')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Agregar desde tus consultas/ })).not.toBeInTheDocument()
    expect(mock.mock.calls.some((c) => String(c[0]).includes('unlinked-names'))).toBe(false)
  })
})
