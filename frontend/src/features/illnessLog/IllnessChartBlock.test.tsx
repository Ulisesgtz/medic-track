import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { IllnessChartBlock } from './IllnessChartBlock'
import { stubApi } from './illnessLog.test-utils'
import type { IllnessChart } from './types'

// specs/082 US2: the chart block. The server decides the plan; the free plan's screen never asks for the data.
const subject = { kind: 'child', childId: 'child-1' } as const
const CHART = '/children/child-1/illness-log/chart'

const older = { id: 'p1', recordedAt: '2026-12-02T20:00:00Z', utcOffsetMinutes: -360, temperature: 37.4, measureSite: 'oral' as const }
const newer = { id: 'p2', recordedAt: '2026-12-03T09:10:00Z', utcOffsetMinutes: -360, temperature: 38.5, measureSite: 'axillary' as const }

function chart(over: Partial<IllnessChart> = {}): IllnessChart {
  return { points: [older, newer], first: '2026-11-01T10:00:00Z', last: newer.recordedAt, ...over }
}

function renderBlock(props: { free?: boolean; desktop?: boolean; planKnown?: boolean } = {}) {
  const onViewPlans = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <IllnessChartBlock subject={subject} free={props.free ?? false} planKnown={props.planKnown} desktop={props.desktop ?? false} onViewPlans={onViewPlans} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onViewPlans }
}

const asked = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.map((c) => new URL(String(c[0]), 'http://x'))
const spanDays = (u: URL) => (new Date(u.searchParams.get('to')!).getTime() - new Date(u.searchParams.get('from')!).getTime()) / 86_400_000

describe('IllnessChartBlock', () => {
  // The temperatures below are fixed dates and the period is counted from «now»: freeze «now» on the day of the newest one,
  // or the test changes its answer as the calendar moves (it failed on 2026-12-06, three days after them).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T18:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  for (const desktop of [false, true]) {
    it(`draws the temperatures written and reads the newest one (${desktop ? 'web' : 'phone'})`, async () => {
      stubApi({ [`GET ${CHART}`]: { body: chart() } })
      renderBlock({ desktop })
      const drawing = await screen.findByRole('img', { name: /Gráfica de temperaturas anotadas: 2 del/ })
      expect(drawing).toBeInTheDocument()
      expect(screen.getByText('3 dic · 03:10 · 38.5 °C · Axilar')).toBeInTheDocument()
    })
  }

  it('moves the reading between the points with the arrows', async () => {
    stubApi({ [`GET ${CHART}`]: { body: chart() } })
    renderBlock()
    const user = userEvent.setup()
    await screen.findByText('3 dic · 03:10 · 38.5 °C · Axilar')
    expect(screen.getByRole('button', { name: 'Temperatura siguiente' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Temperatura anterior' }))
    expect(screen.getByText('2 dic · 14:00 · 37.4 °C · Oral')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Temperatura anterior' })).toBeDisabled()
  })

  it('has no reference line, band or word that qualifies the values', async () => {
    stubApi({ [`GET ${CHART}`]: { body: chart() } })
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <IllnessChartBlock subject={subject} free={false} desktop={false} onViewPlans={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('img', { name: /Gráfica de temperaturas/ })
    const svg = container.querySelector('svg')!
    expect(svg.querySelectorAll('rect[fill]:not([fill="transparent"])')).toHaveLength(0)
    expect(svg.textContent).not.toMatch(/fiebre|alta|normal/i)
  })

  it('asks the period chosen: three days at first, then seven, then everything', async () => {
    const mock = stubApi({ [`GET ${CHART}`]: { body: chart() } })
    renderBlock()
    const user = userEvent.setup()
    await screen.findByRole('img', { name: /Gráfica/ })
    expect(spanDays(asked(mock)[0])).toBeCloseTo(3, 1)
    await user.click(screen.getByRole('button', { name: '7 días' }))
    await waitFor(() => expect(spanDays(asked(mock).at(-1)!)).toBeCloseTo(7, 1))
    await user.click(screen.getByRole('button', { name: 'Todo' }))
    await waitFor(() => expect(asked(mock).at(-1)!.search).toBe(''))
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('goes back a period only while there is something earlier', async () => {
    const mock = stubApi({ [`GET ${CHART}`]: { body: chart() } })
    renderBlock()
    const user = userEvent.setup()
    await screen.findByRole('img', { name: /Gráfica/ })
    const first = asked(mock)[0]
    await user.click(screen.getByRole('button', { name: 'Periodo anterior' }))
    await waitFor(() => expect(new Date(asked(mock).at(-1)!.searchParams.get('from')!).getTime()).toBeLessThan(new Date(first.searchParams.get('from')!).getTime()))
    expect(screen.getByRole('button', { name: 'Periodo siguiente' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Periodo siguiente' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Periodo siguiente' })).toBeDisabled())
  })

  it('cannot go back when nothing was written before the period', async () => {
    stubApi({ [`GET ${CHART}`]: { body: chart({ first: newer.recordedAt }) } })
    renderBlock()
    await screen.findByRole('img', { name: /Gráfica/ })
    expect(screen.getByRole('button', { name: 'Periodo anterior' })).toBeDisabled()
  })

  it('says there are no temperatures in a period without any', async () => {
    stubApi({ [`GET ${CHART}`]: { body: chart({ points: [], first: null, last: null }) } })
    renderBlock()
    expect(await screen.findByText('No hay temperaturas anotadas en estos días.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows the plan card and never asks for the chart on the free plan', async () => {
    const mock = stubApi({})
    const { onViewPlans } = renderBlock({ free: true })
    const user = userEvent.setup()
    const section = screen.getByRole('region', { name: 'Temperatura' })
    expect(within(section).getByText('Plan completo')).toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: 'Ver la gráfica' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText('Gráfica de temperatura').length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('link', { name: /Ver el plan completo/ }))
    expect(onViewPlans).toHaveBeenCalled()
    expect(mock).not.toHaveBeenCalled()
  })

  it('does not ask for the chart while the plan is not known yet (the account is still loading)', async () => {
    const mock = stubApi({})
    renderBlock({ planKnown: false })
    expect(await screen.findByLabelText('Cargando la gráfica')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('shows the plan card in the web design too', () => {
    renderBlock({ free: true, desktop: true })
    const section = screen.getByRole('region', { name: 'Temperatura' })
    expect(within(section).getByRole('button', { name: 'Ver la gráfica' })).toBeInTheDocument()
  })

  it('closes the plan notice with «Ahora no» and stays on the plan card', async () => {
    renderBlock({ free: true })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Ver la gráfica' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver la gráfica' })).toBeInTheDocument()
  })

  it('shows the plan card when the server says the plan is not paid', async () => {
    stubApi({ [`GET ${CHART}`]: { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'illness_chart' } } })
    renderBlock()
    expect(await screen.findByRole('button', { name: 'Ver la gráfica' })).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('says it could not be loaded and tries again', async () => {
    let fail = true
    stubApi({ [`GET ${CHART}`]: () => (fail ? { status: 500, body: { error: 'x' } } : { body: chart() }) })
    renderBlock()
    const user = userEvent.setup()
    expect(await screen.findByText('No pudimos cargar la gráfica.')).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('img', { name: /Gráfica/ })).toBeInTheDocument()
  })

  it('picks the closest temperature when the plot is tapped', async () => {
    stubApi({ [`GET ${CHART}`]: { body: chart() } })
    renderBlock()
    const user = userEvent.setup()
    await screen.findByText('3 dic · 03:10 · 38.5 °C · Axilar')
    await user.click(screen.getByTestId('chart-hit'))
    // the tap lands at x = 0 in jsdom (no layout): the earliest point is the closest
    expect(await screen.findByText('2 dic · 14:00 · 37.4 °C · Oral')).toBeInTheDocument()
  })
})
