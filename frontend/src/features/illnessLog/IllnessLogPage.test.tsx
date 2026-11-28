import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { render } from '@testing-library/react'
import { EntryRow } from './EntryRow'
import { IllnessLogPage } from './IllnessLogPage'
import { IllnessLogSection } from './IllnessLogSection'
import { LinkedEntries } from './LinkedEntries'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { account, callsOf, entry, list, owner, renderAt, stubApi, stubWeb } from './illnessLog.test-utils'

const PATH = '/children/child-1/bitacora'
const ROUTE = '/children/:childId/bitacora'

function api(log = list()) {
  return stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: log } })
}

describe('EntryRow', () => {
  const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

  it('shows what was written and nothing that qualifies it', () => {
    wrap(
      <ul>
        <EntryRow
          entry={entry({ correctedAt: '2026-12-03T10:00:00Z', correctedByName: 'Luis', consultation: { id: 'c9', doctorName: 'Dra. Pérez', date: '2026-12-02' } })}
          editTo="/editar"
          consultationTo={(id) => `/consultations/${id}`}
        />
      </ul>,
    )
    expect(screen.getByText('03:10')).toBeInTheDocument()
    expect(screen.getByText('38.5 °C')).toBeInTheDocument()
    expect(screen.getByText('Axilar')).toBeInTheDocument()
    expect(screen.getByText('Tos')).toBeInTheDocument()
    expect(screen.getByText('vomitó una vez')).toBeInTheDocument()
    expect(screen.getByText('por Ana')).toBeInTheDocument()
    expect(screen.getByText('Corregida el 3 dic por Luis')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Consulta con Dra. Pérez · 2 dic' })).toHaveAttribute('href', '/consultations/c9')
    expect(screen.getByRole('link', { name: 'Corregir la anotación de 03:10' })).toHaveAttribute('href', '/editar')
  })

  it('offers no correction to who cannot edit and no link without a target', () => {
    wrap(
      <ul>
        <EntryRow entry={entry({ canEdit: false, temperature: null, measureSite: null, note: null, symptoms: [], consultation: { id: 'c9', doctorName: 'Dra. Pérez', date: '2026-12-02' } })} editTo="/editar" />
      </ul>,
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Consulta con Dra. Pérez · 2 dic')).toBeInTheDocument()
  })

  it('the compact row carries the day and no meta', () => {
    wrap(
      <ul>
        <EntryRow entry={entry()} compact editTo="/x" />
      </ul>,
    )
    expect(screen.getByText('3 dic · 03:10')).toBeInTheDocument()
    expect(screen.queryByText('por Ana')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('IllnessLogPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the entries by day with the fixed phrase and the way to write', async () => {
    api(list([entry(), entry({ id: 'e2', recordedAt: '2026-12-01T20:00:00Z', temperature: null, measureSite: null, note: 'solo nota', symptoms: [] })]))
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByRole('heading', { name: 'Bitácora', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('38.5 °C')).toBeInTheDocument()
    expect(screen.getByText('solo nota')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Anotaciones' })).getAllByRole('heading', { level: 2 })).toHaveLength(2)
    expect(screen.getByText('Lo anotado es lo que la familia escribió y no sustituye la opinión de su médico.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '+ Anotar' })).toHaveAttribute('href', '/children/child-1/bitacora/nueva')
    expect(screen.getByRole('link', { name: 'Corregir la anotación de 03:10' })).toHaveAttribute('href', '/children/child-1/bitacora/e1/editar')
  })

  it('says when there is nothing yet', async () => {
    api(list([]))
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByText('Todavía no hay anotaciones.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
  })

  it('loads more with the cursor of the page before', async () => {
    const calls: string[] = []
    stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/illness-log': (url) => {
        calls.push(url.search)
        return url.searchParams.get('before') ? { body: list([entry({ id: 'e2', note: 'más vieja', recordedAt: '2026-12-02T09:10:00Z' })], { total: 2 }) } : { body: list([entry()], { nextCursor: 'cur1', total: 2 }) }
      },
    })
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
    expect(await screen.findByText('más vieja')).toBeInTheDocument()
    expect(calls[1]).toBe('?before=cur1')
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
  })

  it('shows an error with retry when the log cannot be read', async () => {
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { status: 500, body: { error: 'x' } } })
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByText(/No pudimos cargar la bitácora/)).toBeInTheDocument()
  })

  it('works in the web design too', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByText('38.5 °C')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '+ Anotar' })).toBeInTheDocument()
  })
})

describe('IllnessLogPage: the chart, the person’s own log and a shared one', () => {
  afterEach(() => vi.unstubAllGlobals())
  const chartBody = { points: [{ id: 'p1', recordedAt: '2026-12-03T09:10:00Z', utcOffsetMinutes: -360, temperature: 38.5, measureSite: 'axillary' }], first: '2026-12-03T09:10:00Z', last: '2026-12-03T09:10:00Z' }

  it('puts the temperature chart above the list for the paid plan', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: list() }, 'GET /children/child-1/illness-log/chart': { body: chartBody } })
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByRole('img', { name: /Gráfica de temperaturas anotadas/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Anotaciones' })).toBeInTheDocument()
    expect(callsOf(mock)).toContain('GET /children/child-1/illness-log/chart')
  })

  it('shows the plan card instead, without asking the chart, on the free plan; the list stays whole', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: account({ plan: 'free' }) }, 'GET /children/child-1/illness-log': { body: list() } })
    renderAt(PATH, <IllnessLogPage />, ROUTE)
    expect(await screen.findByRole('button', { name: 'Ver la gráfica' })).toBeInTheDocument()
    expect(await screen.findByText('38.5 °C')).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain('GET /children/child-1/illness-log/chart')
  })

  it('serves the person’s own log at /yo/bitacora: their entries, written and corrected under /yo', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /accounts/a1/illness-log': { body: list() }, 'GET /accounts/a1/illness-log/chart': { body: chartBody } })
    renderAt('/yo/bitacora', <IllnessLogPage />, '/yo/bitacora')
    expect(await screen.findByText('38.5 °C', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '+ Anotar' })).toHaveAttribute('href', '/yo/bitacora/nueva')
    expect(screen.getByRole('link', { name: 'Corregir la anotación de 03:10' })).toHaveAttribute('href', '/yo/bitacora/e1/editar')
    expect(screen.getByRole('link', { name: '← Ana' })).toHaveAttribute('href', '/yo')
    expect(callsOf(mock).some((c) => c.includes('/children/'))).toBe(false)
  })

  it('shows somebody else’s shared log read only: no way to write or correct', async () => {
    const shared = account({ sharedProfiles: [{ accountId: 'a2', firstName: 'Laura' }] })
    stubApi({ 'GET /accounts/me': { body: shared }, 'GET /accounts/a2/illness-log': { body: list([entry({ canEdit: false })]) }, 'GET /accounts/a2/illness-log/chart': { body: chartBody } })
    renderAt('/personas/a2/bitacora', <IllnessLogPage />, '/personas/:accountId/bitacora')
    expect(await screen.findByText('vomitó una vez')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '+ Anotar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Corregir/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Laura' })).toHaveAttribute('href', '/personas/a2')
  })

  it('says so when the person stopped sharing', async () => {
    stubApi({ 'GET /accounts/me': { body: account() } })
    renderAt('/personas/a2/bitacora', <IllnessLogPage />, '/personas/:accountId/bitacora')
    expect(await screen.findByText('Ya no puedes ver esta bitácora.')).toBeInTheDocument()
  })
})

function renderWithClient(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('IllnessLogSection', () => {
  afterEach(() => vi.unstubAllGlobals())
  const child = { kind: 'child', childId: 'child-1' } as const

  for (const variant of ['phone', 'desktop'] as const) {
    it(`shows the recent entries and the links (${variant})`, async () => {
      const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: list([entry(), entry({ id: 'e2', note: 'otra' })]) } })
      renderWithClient(<IllnessLogSection subject={child} canWrite variant={variant} />)
      const section = await screen.findByRole('region', { name: 'Bitácora' })
      expect((await within(section).findAllByText('38.5 °C')).length).toBe(2)
      expect(within(section).getByRole('link', { name: 'Anotar' })).toHaveAttribute('href', '/children/child-1/bitacora/nueva')
      expect(within(section).getByRole('link', { name: 'Ver toda la bitácora' })).toHaveAttribute('href', '/children/child-1/bitacora')
      expect(String(mock.mock.calls.find((c) => String(c[0]).includes('illness-log'))?.[0])).toContain('limit=3')
    })
  }

  it('says there is nothing when the log is empty', async () => {
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: list([]) } })
    renderWithClient(<IllnessLogSection subject={child} canWrite variant="phone" />)
    expect(await screen.findByText('Todavía no hay anotaciones.')).toBeInTheDocument()
  })

  it('is the person’s own log under /yo', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /accounts/a1/illness-log': { body: list() } })
    renderWithClient(<IllnessLogSection subject={{ kind: 'person', accountId: 'a1' }} canWrite variant="phone" />)
    const section = await screen.findByRole('region', { name: 'Bitácora' })
    await within(section).findByText('38.5 °C')
    expect(within(section).getByRole('link', { name: 'Anotar' })).toHaveAttribute('href', '/yo/bitacora/nueva')
    expect(within(section).getByRole('link', { name: 'Ver toda la bitácora' })).toHaveAttribute('href', '/yo/bitacora')
    expect(callsOf(mock).some((c) => c.includes('/children/'))).toBe(false)
  })

  it('offers no way to write when the session can only read', async () => {
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /accounts/a2/illness-log': { body: list([entry({ canEdit: false })]) } })
    renderWithClient(<IllnessLogSection subject={{ kind: 'person', accountId: 'a2' }} canWrite={false} variant="desktop" />)
    const section = await screen.findByRole('region', { name: 'Bitácora' })
    await within(section).findByText('38.5 °C')
    expect(within(section).queryByRole('link', { name: 'Anotar' })).not.toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Ver toda la bitácora' })).toHaveAttribute('href', '/personas/a2/bitacora')
  })

  it('draws nothing when the log cannot be read (the person stopped sharing)', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /accounts/a2/illness-log': { status: 403, body: { error: 'forbidden' } } })
    const { container } = renderWithClient(<IllnessLogSection subject={{ kind: 'person', accountId: 'a2' }} canWrite={false} variant="phone" />)
    await waitFor(() => expect(callsOf(mock)).toContain('GET /accounts/a2/illness-log'))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

describe('LinkedEntries', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the entries linked to the consultation with a way to the whole log', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: list() } })
    renderWithClient(<LinkedEntries consultationId="k1" subject={{ kind: 'child', childId: 'child-1' }} />)
    expect(await screen.findByRole('heading', { name: 'Anotado en la bitácora' })).toBeInTheDocument()
    expect(screen.getByText('38.5 °C')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Ver toda la bitácora' })).toHaveAttribute('href', '/children/child-1/bitacora'))
    expect(String(mock.mock.calls.find((c) => String(c[0]).includes('illness-log'))?.[0])).toContain('consultationId=k1')
  })

  it('draws nothing when none is linked', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/illness-log': { body: list([]) } })
    const { container } = renderWithClient(<LinkedEntries consultationId="k1" subject={{ kind: 'child', childId: 'child-1' }} />)
    await waitFor(() => expect(callsOf(mock)).toContain('GET /children/child-1/illness-log'))
    expect(container).toBeEmptyDOMElement()
  })

  it('links a person’s own consultation to their own log', async () => {
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /accounts/a1/illness-log': { body: list() } })
    renderWithClient(<LinkedEntries consultationId="k1" subject={{ kind: 'person', accountId: 'a1' }} />)
    expect(await screen.findByText('38.5 °C')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Ver toda la bitácora' })).toHaveAttribute('href', '/yo/bitacora'))
  })
})
