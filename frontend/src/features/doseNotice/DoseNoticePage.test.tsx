import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { MARK_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { OfflineError } from '../../shared/offline/connectivity'
import type { ReminderPayload } from '../reminders/notification'
import { DoseNoticePage } from './DoseNoticePage'
import { NOTICE } from './doseNoticeText'
import type { DoseState } from './api'

// specs/085: the screen of a tapped reminder, in both designs, for each state of the dose.

let desktop = false
vi.mock('../../shared/ui/useIsDesktop', () => ({ useIsDesktop: () => desktop }))

let notice: ReminderPayload | null = null
let noticeById: Record<string, ReminderPayload | null> | null = null
vi.mock('./noticeStore', () => ({ takeNoticeOnce: vi.fn(async (id: string) => (noticeById ? (noticeById[id] ?? null) : notice)) }))

const at = (hour: number, minute = 0) => new Date(2026, 11, 1, hour, minute).toISOString()
const reminder = (extra: Partial<ReminderPayload> = {}): ReminderPayload => ({
  kind: 'detailed', doseId: 'd1', consultationId: 'c1', scheduledAt: at(8), medication: 'Amoxicilina', child: 'Mateo', actionToken: 'tok-1', ...extra,
})
const dose = (extra: Partial<DoseState> = {}): DoseState => ({ status: 'due', kind: 'medication', scheduledAt: at(8), takenBy: null, mine: false, ...extra })
const answer = (status: number, body: unknown = {}) => ({ ok: status < 400, status, json: async () => body })

let fetchMock: ReturnType<typeof vi.fn>
let queryClient: QueryClient

function show() {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/toma#AAAAAAAAAAAAAAAAAAAAAA']}>
        <Routes>
          <Route path="/toma" element={<DoseNoticePage />} />
          <Route path="*" element={<p>otra pantalla</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** The API answers `status` to the read and `taken` to the mark. */
function api(status: DoseState | number, taken?: DoseState | number | Error) {
  fetchMock.mockImplementation(async (url: string) => {
    const reply = url.endsWith('/status') ? status : taken
    if (reply instanceof Error) throw reply
    return typeof reply === 'number' ? answer(reply) : answer(200, reply)
  })
}

beforeEach(() => {
  desktop = false
  notice = reminder()
  noticeById = null
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe.each([false, true])('DoseNoticePage (desktop: %s)', (isDesktop) => {
  beforeEach(() => {
    desktop = isDesktop
  })

  it('shows the dose and marks it with the button, saying the hour it was marked', async () => {
    api(dose(), dose({ status: 'taken', mine: true, takenBy: { name: 'Ana', at: at(8, 2) } }))
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    show()

    expect(await screen.findByRole('heading', { name: NOTICE.titleDose })).toHaveFocus()
    expect(screen.getByText('08:00')).toBeInTheDocument()
    expect(screen.getByText('Amoxicilina · Mateo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.detail })).toHaveAttribute('href', '/consultations/c1')

    await userEvent.click(await screen.findByRole('button', { name: 'Tomada' }))
    expect(await screen.findByText('Marcada a las 08:02')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tomada' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.home })).toHaveAttribute('href', '/home')
    expect(fetchMock.mock.calls.map(([url]) => url as string).map((url) => url.replace(/^.*\/reminders/, ''))).toEqual(['/actions/status', '/actions/taken'])
    expect(spy.mock.calls.map(([filter]) => filter?.queryKey?.[0])).toEqual(['consultation', 'overview', 'routines', 'routine', 'child-device'])
  })

  it('shows who marked it first when somebody else did, with no button', async () => {
    api(dose({ status: 'taken', takenBy: { name: 'Luis', at: at(8, 1) } }))
    show()
    expect(await screen.findByText('Ya está marcada · por Luis, 08:01')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.detail })).toBeInTheDocument()
  })

  it('says a dose marked while the screen was open was marked by somebody else', async () => {
    api(dose(), dose({ status: 'taken', mine: false, takenBy: { name: 'Luis', at: at(8, 1) } }))
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Tomada' }))
    expect(await screen.findByText('Ya está marcada · por Luis, 08:01')).toBeInTheDocument()
  })

  it('says a canceled dose is no longer available and offers no mark', async () => {
    api(dose({ status: 'canceled' }))
    show()
    expect(await screen.findByText(NOTICE.unavailable)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.home })).toBeInTheDocument()
  })

  it('says the same when the mark itself is refused', async () => {
    api(dose(), 409)
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Tomada' }))
    expect(await screen.findByText(NOTICE.unavailable)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says an expired reminder expired and offers to open the app', async () => {
    api(403)
    show()
    expect(await screen.findByText(NOTICE.expired)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.open })).toHaveAttribute('href', '/home')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('cannot find a reminder that was not saved, and never asks the server', async () => {
    notice = null
    show()
    expect(await screen.findByText(NOTICE.notFound)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cannot use a reminder without a token', async () => {
    notice = reminder({ actionToken: undefined })
    show()
    expect(await screen.findByText(NOTICE.notFound)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says «Realizado» for an activity', async () => {
    notice = reminder({ source: 'activity', medication: 'Salir a correr', child: undefined, consultationId: undefined, routineId: 'r1' })
    api(dose({ kind: 'activity' }))
    show()
    expect(await screen.findByRole('heading', { name: NOTICE.titleActivity })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Realizado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: NOTICE.detail })).toHaveAttribute('href', '/actividades/r1')
  })

  it('does not paint the mark without a connection and says what it needs', async () => {
    api(dose(), new OfflineError())
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Tomada' }))
    expect(await screen.findByText(MARK_NEEDS_CONNECTION)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tomada' })).toBeEnabled()
    expect(screen.queryByText(/Marcada a las/)).not.toBeInTheDocument()
  })

  it('still offers the mark when the state could not be read, and tells a failed mark', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/status')) throw new OfflineError()
      return answer(500)
    })
    show()
    expect(await screen.findByText(NOTICE.unread)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tomada' }))
    expect(await screen.findByText(NOTICE.markFailed)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tomada' })).toBeEnabled())
  })

  it('names the button after what it says, so voice control finds it', async () => {
    api(dose())
    show()
    const button = await screen.findByRole('button', { name: /^Tomada/ })
    expect(button).toHaveAccessibleName('Tomada')
  })
})

describe('DoseNoticePage designs', () => {
  it('draws one design at a time', async () => {
    api(dose())
    desktop = true
    const { container, unmount } = show()
    await screen.findByRole('button', { name: 'Tomada' })
    expect(container.querySelector('section')?.className).toContain('max-w-[480px]')
    unmount()
    desktop = false
    const phone = show()
    await screen.findByRole('button', { name: 'Tomada' })
    expect(phone.container.querySelector('main')?.className).toContain('max-w-[430px]')
    expect(phone.container.querySelector('section')?.className).not.toContain('max-w-[480px]')
  })
})

describe('DoseNoticePage with another reminder tapped', () => {
  it('starts over with the new one when the address changes while it is open', async () => {
    const first = 'A'.repeat(22)
    const second = 'B'.repeat(22)
    noticeById = { [first]: reminder({ medication: 'Amoxicilina' }), [second]: reminder({ medication: 'Ibuprofeno', actionToken: 'tok-2' }) }
    api(dose())
    function Tap() {
      const navigate = useNavigate()
      return <button onClick={() => navigate(`/toma#${second}`)}>otro aviso</button>
    }
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/toma#${first}`]}>
          <Tap />
          <Routes>
            <Route path="/toma" element={<DoseNoticePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Amoxicilina · Mateo')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'otro aviso' }))
    expect(await screen.findByText('Ibuprofeno · Mateo')).toBeInTheDocument()
    expect(screen.queryByText('Amoxicilina · Mateo')).not.toBeInTheDocument()
  })
})
