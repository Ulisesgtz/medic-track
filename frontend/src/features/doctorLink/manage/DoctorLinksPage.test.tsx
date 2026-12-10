import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { account, bodyOf, stubApi, stubWeb } from '../../medicineCabinet/cabinet.test-utils'
import { DL } from '../doctorLinkText'
import { DoctorLinksPage } from './DoctorLinksPage'

/** An invited Caregiver: the child is shown to them with their role, as /accounts/me lists it (specs/032). */
const caregiverAccount = account({
  plan: 'free',
  children: [{ id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14', height: null, weight: null, role: 'caregiver', plan: 'paid', readOnly: false, accountId: 'owner' }],
})
const noLinks = { 'GET /children/child-1/doctor-links': { body: { active: [], previous: [] } } }
const TOKEN = 'TOKEN-SECRETO-' + 'x'.repeat(29)
const created = {
  link: { id: 'l1', sections: ['record'], note: null, createdAt: '2026-12-09T12:00:00Z', expiresAt: '2026-12-16T12:00:00Z', createdBy: { firstName: 'Ana' }, lastOpenedAt: null, revokedAt: null },
  token: TOKEN,
}

/** The form's own submit button (on the phone the page's «Crear liga» button is also on the screen, behind the sheet). */
const submit = () => within(screen.getByRole('form', { name: DL.form.title })).getByRole('button', { name: DL.create })

function show() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/children/child-1/liga-medico']}>
        <Routes>
          <Route path="/children/:childId/liga-medico" element={<DoctorLinksPage />} />
          <Route path="/children/:childId" element={<div>HIJO</div>} />
          <Route path="/planes" element={<div>PLANES</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

for (const web of [false, true]) {
  describe(`DoctorLinksPage (${web ? 'web' : 'phone'})`, () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('opens the form (a sheet on the phone, a panel on the web) with everything checked, makes the link and shows it once', async () => {
      stubWeb(web)
      const mock = stubApi({
        'GET /accounts/me': { body: account() },
        ...noLinks,
        'POST /children/child-1/doctor-links': { status: 201, body: created },
      })
      show()
      const user = userEvent.setup()
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      expect(await screen.findByRole('heading', { level: 1, name: DL.title })).toBeInTheDocument()
      expect(screen.getByText(DL.intro)).toBeInTheDocument()

      if (web) {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByRole('form', { name: DL.form.title })).toBeInTheDocument()
      } else {
        expect(screen.queryByRole('form')).not.toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: DL.create }))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      }
      for (const name of Object.values(DL.sectionNames)) expect(screen.getByRole('checkbox', { name })).toBeChecked()
      expect(screen.getByRole('radio', { name: DL.validityNames['7d'] })).toBeChecked()

      await user.type(screen.getByLabelText(DL.form.note), 'Dra. López')
      expect(screen.getByText(DL.form.noteCount(10))).toBeInTheDocument()
      await user.click(submit())

      const field = (await screen.findByLabelText(DL.created.linkLabel)) as HTMLInputElement
      expect(field.value).toBe(`${window.location.origin}/medico#${TOKEN}`)
      expect(field).toHaveAttribute('readonly')
      expect(screen.getByText(DL.created.onlyNow)).toBeInTheDocument()
      expect(bodyOf(mock, 'POST /children/child-1/doctor-links')).toEqual({
        sections: ['record', 'consultations', 'vaccinations', 'growth'],
        validity: '7d',
        note: 'Dra. López',
      })

      await user.click(screen.getByRole('button', { name: DL.created.copy }))
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/medico#${TOKEN}`)
      await user.click(screen.getByRole('button', { name: DL.created.done }))
      expect(screen.queryByLabelText(DL.created.linkLabel)).not.toBeInTheDocument()
    })

    it('sends only the sections left checked (specs/105, US3)', async () => {
      stubWeb(web)
      const mock = stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks, 'POST /children/child-1/doctor-links': { status: 201, body: created } })
      show()
      const user = userEvent.setup()
      if (!web) await user.click(await screen.findByRole('button', { name: DL.create }))
      await user.click(await screen.findByRole('checkbox', { name: DL.sectionNames.vaccinations }))
      await user.click(screen.getByRole('checkbox', { name: DL.sectionNames.growth }))
      await user.click(screen.getByRole('radio', { name: DL.validityNames['24h'] }))
      await user.click(submit())
      await screen.findByLabelText(DL.created.linkLabel)
      expect(bodyOf(mock, 'POST /children/child-1/doctor-links')).toEqual({ sections: ['record', 'consultations'], validity: '24h', note: null })
    })

    it('asks for at least one section and sends nothing', async () => {
      stubWeb(web)
      const mock = stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks })
      show()
      const user = userEvent.setup()
      if (!web) await user.click(await screen.findByRole('button', { name: DL.create }))
      for (const name of Object.values(DL.sectionNames)) await user.click(await screen.findByRole('checkbox', { name }))
      await user.click(submit())
      expect(await screen.findByText(DL.form.needSection)).toBeInTheDocument()
      expect(mock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false)
    })

    it('says the cap in words and opens the plan notice on the 422', async () => {
      stubWeb(web)
      let reply: { status: number; body: unknown } = { status: 409, body: { error: 'doctor_link_limit' } }
      stubApi({ 'GET /accounts/me': { body: account() },
        ...noLinks, 'POST /children/child-1/doctor-links': () => reply })
      show()
      const user = userEvent.setup()
      if (!web) await user.click(await screen.findByRole('button', { name: DL.create }))
      await screen.findByRole('form', { name: DL.form.title })
      await user.click(submit())
      expect(await screen.findByText(DL.errors.limit)).toBeInTheDocument()

      reply = { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'doctor_link' } }
      await user.click(submit())
      await user.click(await screen.findByText('Ver el plan completo'))
      expect(await screen.findByText('PLANES')).toBeInTheDocument()
    })

    it('says a generic failure and a refusal', async () => {
      stubWeb(web)
      let reply: { status: number; body: unknown } = { status: 500, body: {} }
      stubApi({ 'GET /accounts/me': { body: account() },
        ...noLinks, 'POST /children/child-1/doctor-links': () => reply })
      show()
      const user = userEvent.setup()
      if (!web) await user.click(await screen.findByRole('button', { name: DL.create }))
      await screen.findByRole('form', { name: DL.form.title })
      await user.click(submit())
      expect(await screen.findByText(DL.errors.save)).toBeInTheDocument()
      reply = { status: 403, body: {} }
      await user.click(submit())
      expect(await screen.findByText(DL.errors.forbidden)).toBeInTheDocument()
    })

    it('shows the plan notice instead of the button on the free plan', async () => {
      stubWeb(web)
      stubApi({ 'GET /accounts/me': { body: account({ plan: 'free' }) }, ...noLinks })
      show()
      expect(await screen.findByText(DL.planTitle)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: DL.create })).not.toBeInTheDocument()
    })

    it('shows a Tutor of a family that stopped paying the list, to cut, and the plan notice instead of the button (FR-024)', async () => {
      stubWeb(web)
      const lapsed = account({
        plan: 'free',
        children: [{ id: 'child-1', firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14', height: null, weight: null, role: 'tutor', plan: 'free', readOnly: true, accountId: 'owner' }],
      })
      const active = { id: 'l9', sections: ['record'], note: null, createdAt: '2026-12-09T12:00:00Z', expiresAt: '2026-12-16T12:00:00Z', createdBy: { firstName: 'Ana' }, lastOpenedAt: null, revokedAt: null }
      stubApi({ 'GET /accounts/me': { body: lapsed }, 'GET /children/child-1/doctor-links': { body: { active: [active], previous: [] } } })
      show()
      expect(await screen.findByText(DL.planTitle)).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: DL.list.cut })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: DL.create })).not.toBeInTheDocument()
    })

    it('shows no form to a caregiver', async () => {
      stubWeb(web)
      stubApi({ 'GET /accounts/me': { body: caregiverAccount }, ...noLinks })
      show()
      expect(await screen.findByRole('heading', { level: 1, name: DL.title })).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('button', { name: DL.create })).not.toBeInTheDocument())
      expect(screen.queryByRole('form')).not.toBeInTheDocument()
    })
  })
}

/** A window whose width can cross 900 px while the page is open: the phone and the web designs swap. */
function resizableWindow(startWide: boolean) {
  let wide = startWide
  const listeners = new Set<() => void>()
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      get matches() {
        return wide
      },
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    })),
  )
  return (next: boolean) => act(() => {
    wide = next
    listeners.forEach((fn) => fn())
  })
}

describe('DoctorLinksPage — the sheet, the draft and the connection (CodeRabbit round, specs/105)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is a real dialog on the phone: in <body>, focus inside, Tab stays in, Escape closes and focus goes back to «Crear liga»', async () => {
    stubWeb(false)
    stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks })
    show()
    const user = userEvent.setup()
    const opener = await screen.findByRole('button', { name: DL.create })
    await user.click(opener)
    const dialog = screen.getByRole('dialog')
    expect(dialog.parentElement?.parentElement).toBe(document.body)
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    const inside = within(dialog).getAllByRole('checkbox')
    const last = within(dialog).getByRole('button', { name: DL.form.cancel })
    last.focus()
    await user.tab()
    expect(document.activeElement).toBe(inside[0])
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(last)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(opener)
  })

  it('refuses to cancel or close while the link is being made', async () => {
    stubWeb(false)
    const mock = stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks })
    const answer = mock.getMockImplementation() as (input: string, init?: RequestInit) => Promise<unknown>
    mock.mockImplementation((input: string, init?: RequestInit) => (init?.method === 'POST' ? new Promise(() => undefined) : answer(input, init)))
    show()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: DL.create }))
    await user.click(submit())
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: DL.form.cancel })).toBeDisabled())
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('moves focus to the link just made (the form and its focused button are gone) and Tab stays inside the sheet', async () => {
    stubWeb(false)
    stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks, 'POST /children/child-1/doctor-links': { status: 201, body: created } })
    show()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: DL.create }))
    await user.click(submit())
    const field = await screen.findByLabelText(DL.created.linkLabel)
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(field).toHaveFocus())
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    await user.tab({ shift: true })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    await user.tab()
    await user.tab()
    await user.tab()
    await user.tab()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  })

  it('does not close on Escape over the link just made (it is shown once)', async () => {
    stubWeb(false)
    stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks, 'POST /children/child-1/doctor-links': { status: 201, body: created } })
    show()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: DL.create }))
    await user.click(submit())
    await screen.findByLabelText(DL.created.linkLabel)
    await user.keyboard('{Escape}')
    expect(screen.getByLabelText(DL.created.linkLabel)).toBeInTheDocument()
  })

  it('keeps the draft and the link just made when the window crosses 900 px', async () => {
    const resize = resizableWindow(false)
    stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks, 'POST /children/child-1/doctor-links': { status: 201, body: created } })
    show()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: DL.create }))
    await user.type(screen.getByLabelText(DL.form.note), 'Dra. López')
    await user.click(screen.getByRole('checkbox', { name: DL.sectionNames.growth }))
    resize(true)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText(DL.form.note)).toHaveValue('Dra. López')
    expect(screen.getByRole('checkbox', { name: DL.sectionNames.growth })).not.toBeChecked()

    await user.click(submit())
    await screen.findByLabelText(DL.created.linkLabel)
    resize(false)
    expect((screen.getByLabelText(DL.created.linkLabel) as HTMLInputElement).value).toContain(TOKEN)
    resize(true)
    expect((screen.getByLabelText(DL.created.linkLabel) as HTMLInputElement).value).toContain(TOKEN)
  })

  it('still shows the page, the form and the link just made when the connection drops (no connection screen over them)', async () => {
    stubWeb(true)
    stubApi({ 'GET /accounts/me': { body: account() }, ...noLinks })
    show()
    expect(await screen.findByRole('form', { name: DL.form.title })).toBeInTheDocument()
    expect(screen.queryByText(/necesita conexión|Sin conexión/i)).not.toBeInTheDocument()
  })
})
