import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { DoctorsEntry } from './DoctorsEntry'
import { showsDoctors } from './doctorsAccess'
import { account, caregiver, doctor, stubApi } from './doctors.test-utils'
import type { Account } from '../home/types'

vi.mock('@clerk/react', () => ({ useAuth: vi.fn() }))

const asAccount = (a: unknown) => a as Account
const childRole = account({ family: { role: 'child', ownerAccountId: 'owner', ownerName: 'Ana', plan: 'paid', readOnly: false } })

function show(acc: unknown) {
  vi.mocked(useAuth).mockReturnValue({ getToken: async () => 't' } as unknown as ReturnType<typeof useAuth>)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DoctorsEntry account={asAccount(acc)} className="row" titleClass="title" valueClass="value" />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DoctorsEntry (specs/099, mock G)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('links to the directory with how many doctors are saved', async () => {
    stubApi({ 'GET /accounts/a1/doctors': { body: { doctors: [doctor(), doctor({ id: 'd2' })], canEdit: true } } })
    show(account())
    expect(await screen.findByText('2 doctores guardados')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Doctores/ })).toHaveAttribute('href', '/doctores')
  })

  it('says one doctor, or invites to start when there are none', async () => {
    stubApi({ 'GET /accounts/a1/doctors': { body: { doctors: [doctor()], canEdit: true } } })
    show(account())
    expect(await screen.findByText('1 doctor guardado')).toBeInTheDocument()
  })

  it('invites to start with an empty directory', async () => {
    stubApi({ 'GET /accounts/a1/doctors': { body: { doctors: [], canEdit: true } } })
    show(account())
    expect(await screen.findByText('Guarda a los doctores de tu familia')).toBeInTheDocument()
  })

  it('a Caregiver sees it, on the owner directory', async () => {
    stubApi({ 'GET /accounts/owner/doctors': { body: { doctors: [doctor()], canEdit: false } } })
    show(caregiver)
    expect(await screen.findByText('1 doctor guardado')).toBeInTheDocument()
  })

  it('a Child-role member gets no row and asks for nothing', () => {
    const mock = stubApi({})
    show(childRole)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
    expect(showsDoctors(asAccount(childRole))).toBe(false)
    expect(showsDoctors(asAccount(account()))).toBe(true)
  })

  it('says nothing about the count while the list is loading or when it did not answer as a list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ owner: 'x' }) }))
    show(account())
    expect(await screen.findByRole('link', { name: 'Doctores' })).toBeInTheDocument()
  })
})
