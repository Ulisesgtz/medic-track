import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { account, callsOf, stubApi, stubWeb } from '../../medicineCabinet/cabinet.test-utils'
import { DL } from '../doctorLinkText'
import type { DoctorLink, PreviousDoctorLink } from '../types'
import { DoctorLinksPage } from './DoctorLinksPage'

const link = (over: Partial<DoctorLink> = {}): DoctorLink => ({
  id: 'l1',
  sections: ['consultations', 'record'],
  note: 'Dra. López',
  createdAt: '2026-12-09T18:00:00Z',
  expiresAt: '2026-12-16T18:00:00Z',
  createdBy: { firstName: 'Ana' },
  lastOpenedAt: null,
  revokedAt: null,
  ...over,
})
const previous = (over: Partial<PreviousDoctorLink> = {}): PreviousDoctorLink => ({ ...link({ id: 'p1' }), endedAt: '2026-12-10T18:00:00Z', endReason: 'revoked', ...over })

/** An invited Caregiver: the child is shown to them with their role, as /accounts/me lists it (specs/032). */
const caregiverAccount = account({
  plan: 'free',
  children: [{ id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14', height: null, weight: null, role: 'caregiver', plan: 'paid', readOnly: false, accountId: 'owner' }],
})

const LIST = 'GET /children/child-1/doctor-links'
const CUT = (id: string) => `POST /children/child-1/doctor-links/${id}/revoke`

function show() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/children/child-1/liga-medico']}>
        <Routes>
          <Route path="/children/:childId/liga-medico" element={<DoctorLinksPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

for (const web of [false, true]) {
  describe(`The list of links (${web ? 'web' : 'phone'})`, () => {
    it('shows each link: the note, what it shows, when it ends, who made it, and when it was last opened', async () => {
      stubWeb(web)
      stubApi({
        'GET /accounts/me': { body: account() },
        [LIST]: { body: { active: [link({ lastOpenedAt: '2026-12-10T23:40:00Z' }), link({ id: 'l2', note: null, createdBy: null })], previous: [] } },
      })
      show()
      const cards = await screen.findAllByRole('listitem')
      expect(cards).toHaveLength(2)
      const first = within(cards[0])
      expect(first.getByText('Dra. López')).toBeInTheDocument()
      expect(first.getByText('Consultas · Ficha')).toBeInTheDocument()
      expect(first.getByText(/^Vence el 16 dic, /)).toBeInTheDocument()
      expect(first.getByText(/^Creada por Ana el 09 dic$/)).toBeInTheDocument()
      expect(first.getByText(/^Abierta por última vez: 10 dic, /)).toBeInTheDocument()
      const second = within(cards[1])
      expect(second.getByText(DL.list.noNote)).toBeInTheDocument()
      expect(second.getByText(/^Creada por alguien de la familia el /)).toBeInTheDocument()
      expect(second.getByText(DL.list.neverOpened)).toBeInTheDocument()
      expect(screen.getByText(DL.list.noEdit)).toBeInTheDocument()
      expect(screen.queryByText(DL.empty)).not.toBeInTheDocument()
    })

    it('writes every date of a card in Mexico City time, the evening before in UTC terms (CodeRabbit)', async () => {
      stubWeb(web)
      stubApi({
        'GET /accounts/me': { body: account() },
        [LIST]: { body: { active: [link({ createdAt: '2026-12-10T05:10:00Z', expiresAt: '2026-12-17T05:10:00Z', lastOpenedAt: '2026-12-10T05:30:00Z' })], previous: [] } },
      })
      show()
      const card = within((await screen.findAllByRole('listitem'))[0])
      expect(card.getByText('Vence el 16 dic, 23:10')).toBeInTheDocument()
      expect(card.getByText('Abierta por última vez: 09 dic, 23:30')).toBeInTheDocument()
      expect(card.getByText('Creada por Ana el 09 dic')).toBeInTheDocument()
    })

    it('says there are none only when nothing is in force or ended', async () => {
      stubWeb(web)
      stubApi({ 'GET /accounts/me': { body: account() }, [LIST]: { body: { active: [], previous: [] } } })
      show()
      expect(await screen.findByText(DL.empty)).toBeInTheDocument()
    })

    it('asks before cutting and then cuts; the list is asked again', async () => {
      stubWeb(web)
      let cut = false
      const mock = stubApi({
        'GET /accounts/me': { body: account() },
        [LIST]: () => ({ body: cut ? { active: [], previous: [previous({ id: 'l1' })] } : { active: [link()], previous: [] } }),
        [CUT('l1')]: () => {
          cut = true
          return { body: { link: link({ revokedAt: '2026-12-10T18:00:00Z' }) } }
        },
      })
      show()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: DL.list.cut }))
      expect(screen.getByText(DL.list.cutTitle)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: DL.list.cutCancel }))
      expect(screen.queryByText(DL.list.cutTitle)).not.toBeInTheDocument()
      expect(callsOf(mock)).not.toContain(CUT('l1'))

      await user.click(screen.getByRole('button', { name: DL.list.cut }))
      await user.click(screen.getByRole('button', { name: DL.list.cutConfirm }))
      await waitFor(() => expect(callsOf(mock)).toContain(CUT('l1')))
      await user.click(await screen.findByRole('button', { name: /Anteriores/ }))
      expect(await screen.findByText(/^Cortada el 10 dic, /)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: DL.list.cut })).not.toBeInTheDocument()
    })

    it('folds the previous ones, with when and why they ended', async () => {
      stubWeb(web)
      stubApi({
        'GET /accounts/me': { body: account() },
        [LIST]: { body: { active: [], previous: [previous(), previous({ id: 'p2', endReason: 'expired', endedAt: '2026-12-08T10:00:00Z' })] } },
      })
      show()
      const toggle = await screen.findByRole('button', { name: /Anteriores/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText(/^Cortada el/)).not.toBeInTheDocument()
      await userEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText(/^Cortada el 10 dic/)).toBeInTheDocument()
      expect(screen.getByText(/^Venció el 08 dic/)).toBeInTheDocument()
      await userEvent.click(toggle)
      expect(screen.queryByText(/^Cortada el/)).not.toBeInTheDocument()
    })

    it('says an expired link can no longer be cut and says a failure', async () => {
      stubWeb(web)
      let reply: { status: number; body: unknown } = { status: 409, body: { error: 'doctor_link_ended' } }
      stubApi({ 'GET /accounts/me': { body: account() }, [LIST]: { body: { active: [link()], previous: [] } }, [CUT('l1')]: () => reply })
      show()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: DL.list.cut }))
      await user.click(screen.getByRole('button', { name: DL.list.cutConfirm }))
      expect(await screen.findByText(DL.list.cutEnded)).toBeInTheDocument()
      reply = { status: 500, body: {} }
      await user.click(screen.getByRole('button', { name: DL.list.cutConfirm }))
      expect(await screen.findByText(DL.list.cutFailed)).toBeInTheDocument()
    })

    it('on the free plan shows the plan notice instead of «Crear liga», and still the list and «Cortar liga»', async () => {
      stubWeb(web)
      stubApi({ 'GET /accounts/me': { body: account({ plan: 'free' }) }, [LIST]: { body: { active: [link()], previous: [] } } })
      show()
      expect(await screen.findByText(DL.planTitle)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: DL.create })).not.toBeInTheDocument()
      expect(await screen.findByText('Dra. López')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: DL.list.cut })).toBeEnabled()
    })

    it('asks again when the list could not be read', async () => {
      stubWeb(web)
      let fail = true
      stubApi({
        'GET /accounts/me': { body: account() },
        [LIST]: () => (fail ? { status: 500, body: {} } : { body: { active: [link()], previous: [] } }),
      })
      show()
      const user = userEvent.setup()
      expect(await screen.findByText(DL.listFailed)).toBeInTheDocument()
      fail = false
      await user.click(screen.getByRole('button', { name: DL.retry }))
      expect(await screen.findByText('Dra. López')).toBeInTheDocument()
    })

    it('shows a caregiver neither the list nor a form', async () => {
      stubWeb(web)
      const mock = stubApi({ 'GET /accounts/me': { body: caregiverAccount }, [LIST]: { body: { active: [link()], previous: [] } } })
      show()
      expect(await screen.findByRole('heading', { level: 1, name: DL.title })).toBeInTheDocument()
      expect(screen.queryByText('Dra. López')).not.toBeInTheDocument()
      expect(callsOf(mock)).not.toContain(LIST)
    })
  })
}
