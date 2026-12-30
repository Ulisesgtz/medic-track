/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { stubWeb } from '../../medicineCabinet/cabinet.test-utils'
import { DL } from '../doctorLinkText'
import type { DoctorConsultation, DoctorView } from '../types'
import { formatMexicoCity, hasText, tokenFromHash } from './format'
import { printSheetCss } from './printSheet'
import { LOGO, WORDMARK } from '../../../shared/ui/logoShape'
import { useViewerDesktop } from './useViewerDesktop'
import { DoctorViewPage } from './DoctorViewPage'

const TOKEN = 'T'.repeat(43)

export const fullView: DoctorView = {
  child: { firstName: 'Mateo', lastName: 'Pérez', birthDate: '2021-03-14' },
  viewedAt: '2026-12-09T23:40:00Z',
  expiresAt: '2026-12-16T17:00:00Z',
  sections: ['consultations', 'record', 'vaccinations', 'growth'],
  consultations: [
    {
      date: '2026-11-28',
      doctorName: 'Dra. López',
      symptoms: ['Fiebre'],
      notes: 'Fiebre por las noches.',
      recordOnly: false,
      medications: [
        {
          name: 'Paracetamol',
          kind: 'scheduled',
          indication: null,
          frequencyHours: 8,
          durationDays: 3,
          startTime: '08:00',
          endedOn: '2026-12-01',
        },
        {
          name: 'Ibuprofeno',
          kind: 'as_needed',
          indication: 'En caso de dolor',
          frequencyHours: 0,
          durationDays: 0,
          startTime: null,
          endedOn: null,
        },
      ],
    },
  ],
  record: {
    bloodType: 'O+',
    allergies: [{ name: 'Penicilina', kind: 'medication', note: 'ronchas' }],
    conditions: [{ name: 'Asma', note: null }],
    pediatrician: { name: 'Dr. Ruiz', phone: '3312345678', office: null },
  },
  vaccinations: [
    { name: 'BCG', doseNumber: 1, appliedOn: '2021-03-15', lot: 'L-1', place: null, notes: null },
  ],
  growth: [{ measuredOn: '2026-10-01', weightKg: 15.2, heightCm: null, note: null }],
}

// The viewer uses only ink and neutral colors. The one exception is the PediTrack logo (`fill-confirmed`, spec 107): it is the brand
// mark, found by its own accessible name. Any other svg (the printer icon, a chart) is checked like the rest of the page.
const STATE_COLOR = /(emerald|red-|amber|green|yellow|orange|pending|confirmed|error)/
function stateColorClasses(root: Element): string {
  return Array.from(root.querySelectorAll('[class]'))
    .filter((el) => !el.closest('svg[aria-label="PediTrack"]'))
    .map((el) => el.getAttribute('class') ?? '')
    .join(' ')
}

function stubView(reply: { status?: number; body?: unknown } | Error) {
  const mock = vi.fn().mockImplementation(async () => {
    if (reply instanceof Error) throw reply
    const status = reply.status ?? 200
    return { ok: status < 300, status, json: async () => reply.body }
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

function show(hash = `#${TOKEN}`) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/medico${hash}`]}>
        <Routes>
          <Route path="/medico" element={<DoctorViewPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('stateColorClasses (the guard of «no state colors»)', () => {
  it('skips the logo only: a state color on any other svg still counts', () => {
    const page = document.createElement('div')
    page.innerHTML =
      '<svg aria-label="PediTrack"><rect class="fill-confirmed"/></svg><svg aria-hidden="true"><path class="fill-error"/></svg>'
    const found = stateColorClasses(page)
    expect(found).not.toMatch(/confirmed/)
    expect(found).toMatch(STATE_COLOR)
    expect(found).toContain('fill-error')
  })
})

describe('format', () => {
  it('writes an instant in Mexico City time, wherever the phone is', () => {
    expect(formatMexicoCity('2026-12-09T23:40:00Z')).toBe('9 dic 2026, 17:40')
    expect(formatMexicoCity('2026-12-16T17:00:00Z')).toBe('16 dic 2026, 11:00')
    expect(formatMexicoCity('2026-01-01T05:30:00Z')).toBe('31 dic 2025, 23:30')
  })

  it('reads the token from the hash', () => {
    expect(tokenFromHash('#abc')).toBe('abc')
    expect(tokenFromHash('')).toBe('')
  })
})

describe('hasText', () => {
  it('tells a value from a field with nothing', () => {
    expect([null, undefined, false, ''].map(hasText)).toEqual([false, false, false, false])
    expect(['0', 0, 'A+'].map(hasText)).toEqual([true, true, true])
  })
})

describe('printSheetCss', () => {
  it('sets a letter sheet with the foot of every sheet in the bottom margin', () => {
    const css = printSheetCss()
    expect(css).toContain('size: letter')
    expect(css).toContain(DL.viewer.footer)
    expect(css).toContain('counter(page)')
    expect(css).toContain('counter(pages)')
    expect(css).toContain('data:image/svg+xml,')
  })

  it('draws the mark of the light background with the light values of the theme, also with the app in dark mode', () => {
    const theme = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
    const light = (name: string) => theme.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))![1]
    const mark = decodeURIComponent(printSheetCss().match(/data:image\/svg\+xml,([^"]+)"/)![1])
    expect(mark).toContain(`rx='${LOGO.tile.radius}' fill='${light('brand-tile')}'`)
    expect(mark).toContain(`d='${LOGO.top}' fill='${light('surface')}'`)
    expect(mark).toContain(`d='${LOGO.bottom}' fill='${light('brand-half')}'`)
    expect(mark).toContain(`d='${LOGO.smile.d}' fill='none' stroke='${light('on-bright')}'`)
    expect(mark.match(/<circle/g)).toHaveLength(LOGO.eyes.length)
  })
})

describe('useViewerDesktop', () => {
  const stubMedia = (desktop: boolean, print: boolean) =>
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === 'print' ? print : desktop,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    )

  it('follows the screen', () => {
    stubMedia(true, false)
    expect(renderHook(() => useViewerDesktop()).result.current).toBe(true)
    stubMedia(false, false)
    expect(renderHook(() => useViewerDesktop()).result.current).toBe(false)
  })

  it('does not turn into the phone design while the sheet is being laid out', () => {
    stubMedia(true, false)
    const { result, rerender } = renderHook(() => useViewerDesktop())
    stubMedia(false, true) // printing: the viewport is the sheet, narrower than 900 px
    rerender()
    expect(result.current).toBe(true)
    stubMedia(false, false) // back on screen at a narrow width
    rerender()
    expect(result.current).toBe(false)
  })
})

describe('DoctorViewPage tables', () => {
  it('lets a long value without spaces wrap inside its cell instead of being cut', async () => {
    stubWeb(true)
    const long = 'A'.repeat(100)
    stubView({
      body: {
        ...fullView,
        vaccinations: [
          {
            name: 'BCG',
            doseNumber: null,
            appliedOn: '2021-03-15',
            lot: null,
            place: null,
            notes: long,
          },
        ],
        growth: [{ measuredOn: '2026-10-01', weightKg: 15.2, heightCm: 90, note: long }],
      },
    })
    show()
    await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
    const cells = screen.getAllByText(long)
    expect(cells).toHaveLength(2)
    for (const cell of cells)
      expect(cell.tagName === 'TD' ? cell : cell.closest('td')).toHaveClass('wrap-anywhere')
  })
})

describe('DoctorViewPage Ficha', () => {
  it('says «Sin anotar» per field when something is recorded, and «Sin registros» only when nothing is', async () => {
    stubWeb(false)
    stubView({
      body: {
        ...fullView,
        sections: ['record'],
        record: { bloodType: 'A+', allergies: [], conditions: [] },
      },
    })
    show()
    await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
    expect(screen.getByText('A+')).toBeInTheDocument()
    expect(screen.getAllByText(DL.viewer.unset)).toHaveLength(3)
    expect(screen.queryByText(DL.viewer.empty)).not.toBeInTheDocument()
  })
})

describe('DoctorViewPage on paper', () => {
  it('keeps a consultation together and its header and «Medicamentos» label from ending a sheet alone', async () => {
    stubWeb(true)
    stubView({ body: fullView })
    const { container } = show()
    await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
    const card = screen.getByText('28 nov 2026').closest('section')
    expect(card).toHaveClass('print:break-inside-avoid')
    expect(screen.getByText('28 nov 2026').parentElement?.parentElement).toHaveClass(
      'print:break-after-avoid',
    )
    expect(screen.getByText('Medicamentos · 2')).toHaveClass('print:break-after-avoid')
    expect(container.querySelectorAll('section.print\\:break-inside-avoid').length).toBeGreaterThan(
      1,
    )
  })
})

for (const web of [false, true]) {
  describe(`DoctorViewPage (${web ? 'web' : 'phone'})`, () => {
    it('shows what the link shares: the strip, the child and the four sections in order, with the token only in the body', async () => {
      stubWeb(web)
      const mock = stubView({ body: fullView })
      show()
      expect(screen.getByText(DL.viewer.loading)).toBeInTheDocument()

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' }),
      ).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.banner)).toBeInTheDocument()
      expect(screen.getByText('Consultado el 9 dic 2026, 17:40')).toBeInTheDocument()
      expect(screen.getByText('Liga válida hasta el 16 dic 2026, 11:00')).toBeInTheDocument()
      expect(screen.getByText(/Nació el 14 mar 2021 · \d+ años?/)).toBeInTheDocument()
      expect(screen.getByText('M', { selector: '[aria-hidden]' })).toBeInTheDocument()
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
        'Ficha',
        'Consultas',
        'Cartilla de vacunación',
        'Crecimiento',
      ])

      // Ficha: each field with its label; what the family left empty says «Sin anotar»
      expect(screen.getByText('O+')).toBeInTheDocument()
      expect(screen.getByText('Penicilina')).toBeInTheDocument()
      expect(screen.getByText('Medicamento')).toBeInTheDocument()
      expect(screen.getByText('ronchas')).toBeInTheDocument()
      expect(screen.getByText('Asma')).toBeInTheDocument()
      expect(screen.getByText('Dr. Ruiz')).toBeInTheDocument()
      expect(screen.getByText('3312345678')).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.record.office)).toBeInTheDocument()
      // Consultas: one card per visit, the medications as prescribed
      expect(screen.getByText(DL.viewer.consultation.overline)).toBeInTheDocument()
      expect(screen.getByText('28 nov 2026')).toBeInTheDocument()
      expect(screen.getByText('Dra. López')).toBeInTheDocument()
      expect(screen.getByText('Fiebre')).toBeInTheDocument()
      expect(screen.getByText('Fiebre por las noches.')).toBeInTheDocument()
      expect(screen.getByText('Medicamentos · 2')).toBeInTheDocument()
      expect(screen.getByText('Paracetamol')).toBeInTheDocument()
      expect(screen.getByText('cada 8 h, 3 días')).toBeInTheDocument()
      expect(screen.getByText('Indicación: Sin anotar · Hora de inicio: 08:00')).toBeInTheDocument()
      expect(screen.getByText('Tratamiento finalizado el 01 dic 2026')).toBeInTheDocument()
      expect(screen.getByText('Ibuprofeno')).toBeInTheDocument()
      expect(
        screen.getByText('Indicación: En caso de dolor · Hora de inicio: Sin anotar'),
      ).toBeInTheDocument()
      expect(screen.getAllByText(/cada \d+ h/)).toHaveLength(1) // an «en caso de» medication has no schedule to say
      expect(screen.queryByText(DL.viewer.consultation.recordOnly)).not.toBeInTheDocument()
      expect(screen.queryByText(/btomas?b|tomada/i)).not.toBeInTheDocument()
      // Cartilla and Crecimiento
      expect(screen.getByText('BCG')).toBeInTheDocument()
      expect(screen.getByText('1.ª dosis')).toBeInTheDocument()
      expect(screen.getByText('15 mar 2021')).toBeInTheDocument()
      expect(screen.getByText('L-1')).toBeInTheDocument()
      expect(screen.getByText('15.2')).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.footer)).toBeInTheDocument()

      // tables on the web, lists of pairs on the phone
      expect(screen.queryAllByRole('table')).toHaveLength(web ? 2 : 0)
      expect(screen.queryAllByRole('columnheader').map((h) => h.textContent)).toEqual(
        web
          ? [
              'Vacuna',
              'Dosis',
              'Fecha de aplicación',
              'Lote',
              'Lugar',
              'Notas',
              'Fecha',
              'Peso (kg)',
              'Talla (cm)',
              'Nota',
            ]
          : [],
      )

      const [url, init] = mock.mock.calls[0] as [string, RequestInit]
      expect(url).not.toContain(TOKEN)
      expect(JSON.parse(String(init.body))).toEqual({ token: TOKEN })
      expect(window.location.href).not.toContain(TOKEN)
    })

    it('shows only the sections the answer has, and «Sin registros» for a chosen one without data', async () => {
      stubWeb(web)
      stubView({
        body: {
          ...fullView,
          sections: ['record', 'growth'],
          consultations: undefined,
          vaccinations: undefined,
          growth: [],
          record: { bloodType: null, allergies: [], conditions: [] },
        },
      })
      show()
      await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
        'Ficha',
        'Crecimiento',
      ])
      expect(screen.getAllByText(DL.viewer.empty)).toHaveLength(2) // Ficha with nothing recorded, and Crecimiento
      expect(screen.queryByText(DL.viewer.unset)).not.toBeInTheDocument()
    })

    it('writes «Solo registro» as text, «Sin anotar» for what is empty and every medication whole, as the family wrote it', async () => {
      stubWeb(web)
      const empty = {
        name: 'PARACETAMOL',
        kind: 'scheduled',
        indication: null,
        frequencyHours: 6,
        durationDays: 7,
        startTime: null,
        endedOn: null,
      }
      stubView({
        body: {
          ...fullView,
          sections: ['consultations'],
          record: undefined,
          vaccinations: undefined,
          growth: undefined,
          consultations: [
            {
              date: '2025-02-04',
              doctorName: 'Erick Rojas',
              symptoms: [],
              notes: '',
              recordOnly: true,
              medications: [empty, { ...empty, name: 'LACTULOSA JARABE', frequencyHours: 12 }],
            },
          ],
        },
      })
      show()
      await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
      expect(screen.getByText('Solo registro')).toBeInTheDocument()
      expect(screen.getByText('PARACETAMOL')).toBeInTheDocument()
      expect(screen.getByText('cada 6 h, 7 días')).toBeInTheDocument()
      expect(screen.getByText('cada 12 h, 7 días')).toBeInTheDocument()
      expect(
        screen.getAllByText('Indicación: Sin anotar · Hora de inicio: Sin anotar'),
      ).toHaveLength(2)
      expect(screen.getAllByText(DL.viewer.unset)).toHaveLength(2) // symptoms and notes
      expect(screen.getByRole('region', { name: 'Consultas' })).toBeInTheDocument()
    })

    it('keeps the title and says «Sin registros» when Consultas was chosen and there are none', async () => {
      stubWeb(web)
      stubView({
        body: {
          ...fullView,
          sections: ['consultations'],
          consultations: [],
          record: undefined,
          vaccinations: undefined,
          growth: undefined,
        },
      })
      show()
      await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
      expect(screen.getByRole('heading', { level: 2, name: 'Consultas' })).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.empty)).toBeInTheDocument()
    })

    it('shows the mark on the strip of every state, without making it a link', async () => {
      stubWeb(web)
      stubView({ status: 404, body: { error: 'link_unavailable' } })
      const { container } = show()
      expect(
        await screen.findByRole('heading', { level: 1, name: DL.viewer.unavailableTitle }),
      ).toBeInTheDocument()
      expect(within(container).getAllByRole('img', { name: 'PediTrack' }).length).toBeGreaterThan(0)
      expect(container.querySelector(`path[d="${WORDMARK.d}"]`)).toBeInTheDocument()
      expect(within(container).queryAllByRole('link')).toHaveLength(0)
    })

    it('shows «Cargando…» as a status while the answer comes', () => {
      stubWeb(web)
      stubView({ body: fullView })
      show()
      expect(screen.getByRole('status')).toHaveTextContent(DL.viewer.loading)
    })

    it('says the same thing when the link is not available, and when there is no token at all', async () => {
      stubWeb(web)
      const mock = stubView({ status: 404, body: { error: 'link_unavailable' } })
      const { unmount } = show()
      expect(await screen.findByText(DL.viewer.unavailableTitle)).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.unavailableText)).toBeInTheDocument()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      unmount()

      mock.mockClear()
      show('')
      expect(await screen.findByText(DL.viewer.unavailableTitle)).toBeInTheDocument()
      expect(mock).not.toHaveBeenCalled()
    })

    it('says there is no connection and tries again on «Reintentar»', async () => {
      stubWeb(web)
      let fail = true
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async () => {
          if (fail) throw new TypeError('network')
          return { ok: true, status: 200, json: async () => fullView }
        }),
      )
      show()
      const user = userEvent.setup()
      expect(await screen.findByText(DL.viewer.offline)).toBeInTheDocument()
      expect(screen.getByText(DL.viewer.offlineText)).toBeInTheDocument()
      fail = false
      await user.click(screen.getByRole('button', { name: DL.viewer.retry }))
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' }),
      ).toBeInTheDocument()
    })

    it('says there is no connection, not «Cargando…», when the request is paused for being offline at mount (CodeRabbit)', async () => {
      stubWeb(web)
      const fetchMock = stubView({ body: fullView })
      onlineManager.setOnline(false)
      try {
        show()
        expect(await screen.findByText(DL.viewer.offline)).toBeInTheDocument()
        expect(screen.getByText(DL.viewer.offlineText)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: DL.viewer.retry })).toBeInTheDocument()
        expect(screen.queryByText(DL.viewer.loading)).not.toBeInTheDocument()
        expect(fetchMock).not.toHaveBeenCalled()
      } finally {
        onlineManager.setOnline(true)
      }
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' }),
      ).toBeInTheDocument()
    })

    it('hides the controls when printing, keeps the strip, and prints on the button', async () => {
      stubWeb(web)
      stubView({ body: fullView })
      const print = vi.fn()
      vi.stubGlobal('print', print)
      show()
      const button = await screen.findByRole('button', { name: DL.viewer.print })
      expect(button.className).toContain('print:hidden')
      expect(
        screen.getByText('Consultado el 9 dic 2026, 17:40').closest('header')?.className ?? '',
      ).not.toContain('print:hidden')
      await userEvent.click(button)
      expect(print).toHaveBeenCalled()
    })

    it('asks search engines and other sites to stay away while it is open, and cleans up after', async () => {
      stubWeb(web)
      stubView({ body: fullView })
      const { unmount } = show()
      await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
      expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, nofollow',
      )
      expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute(
        'content',
        'no-referrer',
      )
      unmount()
      expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
      expect(document.head.querySelector('meta[name="referrer"]')).toBeNull()
    })

    it('uses only ink and neutral colors, never a state color, and offers no way into the app', async () => {
      stubWeb(web)
      stubView({ body: fullView })
      const { container } = show()
      await screen.findByRole('heading', { level: 1, name: 'Mateo Pérez' })
      expect(stateColorClasses(container)).not.toMatch(STATE_COLOR)
      expect(within(container).queryAllByRole('link')).toHaveLength(0)
      expect(within(container).queryByRole('navigation')).toBeNull()
    })
  })
}

const only = (sections: DoctorView['sections']): DoctorView => ({
  ...fullView,
  sections,
  consultations: undefined,
  record: undefined,
  vaccinations: undefined,
  growth: undefined,
})

async function showView(view: DoctorView, desktop = true) {
  stubWeb(desktop)
  stubView({ body: view })
  const result = show()
  await screen.findByText(DL.viewer.banner)
  return result
}

describe('DoctorViewPage details', () => {
  it('draws nothing for a chosen section that came without data, even when another one has data', async () => {
    await showView({ ...only(['record']), growth: fullView.growth })
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0)
  })

  it('opens for a child whose name has no initial to show', async () => {
    await showView({ ...fullView, child: { ...fullView.child, firstName: ' ' } })
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('stretches the print button across the phone and not across the web', async () => {
    await showView(fullView, false)
    expect(screen.getByRole('button', { name: DL.viewer.print })).toHaveClass('w-full')
    expect(screen.getByText('M', { selector: '[aria-hidden]' })).toBeInTheDocument()
  })

  it('keeps the print button at its own width on the web', async () => {
    await showView(fullView, true)
    expect(screen.getByRole('button', { name: DL.viewer.print })).not.toHaveClass('w-full')
  })

  it('writes a plain value in the regular weight and the first column of a table in bold', async () => {
    await showView(fullView, true)
    expect(screen.getByText('Fiebre por las noches.')).not.toHaveClass('font-bold')
    const row = screen.getByText('BCG').closest('tr')
    const cells = within(row as HTMLElement).getAllByRole('cell')
    expect(cells[0]).toHaveClass('font-bold')
    expect(cells[1]).not.toHaveClass('font-bold')
  })
})

describe('DoctorViewPage consultations details', () => {
  const consultation = (over: Partial<DoctorConsultation> = {}): DoctorConsultation => ({
    ...fullView.consultations![0],
    ...over,
  })
  const med = (name: string, over = {}) => ({
    ...fullView.consultations![0].medications[0],
    name,
    ...over,
  })

  it('says the schedule only for a scheduled medication with a frequency, down to every 1 h', async () => {
    await showView({
      ...only(['consultations']),
      consultations: [
        consultation({
          medications: [
            med('Uno', { frequencyHours: 1, durationDays: 2 }),
            med('Cero', { frequencyHours: 0 }),
            med('Libre', { kind: 'as_needed', frequencyHours: 8 }),
          ],
        }),
      ],
    })
    expect(screen.getByText('cada 1 h, 2 días')).toBeInTheDocument()
    expect(screen.getAllByText(/^cada /)).toHaveLength(1)
    // a medication without a schedule has only its name in the row
    expect(screen.getByText('Cero').parentElement?.children).toHaveLength(1)
    expect(screen.getByText('Libre').parentElement?.children).toHaveLength(1)
  })

  it('lists a single medication instead of saying «Sin anotar»', async () => {
    await showView({
      ...only(['consultations']),
      consultations: [consultation({ medications: [med('Solita')] })],
    })
    expect(screen.getByText('Solita')).toBeInTheDocument()
    expect(screen.getByText('Medicamentos · 1')).toBeInTheDocument()
  })

  it('leaves out the doctor when there is no name', async () => {
    await showView({
      ...only(['consultations']),
      consultations: [consultation({ doctorName: '' })],
    })
    expect(screen.getByText('28 nov 2026').parentElement?.children).toHaveLength(2)
  })

  it('lays the symptoms in two columns on the web, half of them in each, and one column on the phone', async () => {
    const five = ['a', 'b', 'c', 'd', 'e']
    const view = { ...only(['consultations']), consultations: [consultation({ symptoms: five })] }
    const web = await showView(view, true)
    expect(screen.getByText('a').closest('ul')).toHaveStyle({ gridTemplateRows: 'repeat(3, auto)' })
    web.unmount()
    await showView(view, false)
    expect(screen.getByText('a').closest('ul')).toHaveStyle({ gridTemplateRows: 'repeat(5, auto)' })
  })
})

describe('DoctorViewPage record details', () => {
  const record = (pediatrician: Partial<NonNullable<DoctorView['record']>>) => ({
    ...only(['record']),
    record: { bloodType: null, allergies: [], conditions: [], ...pediatrician },
  })

  it('does not say «Sin registros» when only the pediatrician phone or office was written', async () => {
    const phone = await showView(
      record({ pediatrician: { name: '', phone: '3312345678', office: null } }),
    )
    expect(screen.queryByText(DL.viewer.empty)).not.toBeInTheDocument()
    phone.unmount()
    await showView(record({ pediatrician: { name: '', phone: null, office: 'Consultorio 2' } }))
    expect(screen.queryByText(DL.viewer.empty)).not.toBeInTheDocument()
  })

  it('spaces the pediatrician closer to its fields than an allergy', async () => {
    await showView(fullView)
    expect(screen.getByText('Penicilina').parentElement).toHaveClass('gap-1.5')
    expect(screen.getByText('Dr. Ruiz').parentElement).toHaveClass('gap-2')
  })
})
