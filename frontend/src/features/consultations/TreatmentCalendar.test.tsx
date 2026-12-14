import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TreatmentCalendar } from './TreatmentCalendar'
import { initialDay, numbered } from './treatmentDays'
import type { Medication } from './types'

// Local dates, so the tests read the same in any time zone.
const at = (month: number, day: number, hour: number) => new Date(2026, month - 1, day, hour).toISOString()

function med(id: string, name: string, days: [number, number][], hours: number[] = [8], endedAt: string | null = null): Medication {
  // The server cancels the unmarked doses after the end; the fixtures say it the same way.
  const statusOf = (instant: string) => (endedAt && new Date(instant) > new Date(endedAt) ? ('canceled' as const) : ('pending' as const))
  return {
    id,
    name,
    frequencyHours: 24,
    durationDays: days.length,
    startTime: null,
    endedAt,
    extendableDoses: 0,
    extensions: [],
    doses: days.flatMap(([m, d]) =>
      hours.map((h) => ({ id: `${id}-${m}-${d}-${h}`, scheduledAt: at(m, d, h), taken: false, status: statusOf(at(m, d, h)) })),
    ),
  }
}

const range = (from: [number, number], to: [number, number]): [number, number][] => {
  const out: [number, number][] = []
  for (let t = new Date(2026, from[0] - 1, from[1]); t <= new Date(2026, to[0] - 1, to[1]); t.setDate(t.getDate() + 1)) {
    out.push([t.getMonth() + 1, t.getDate()])
  }
  return out
}

const amoxicilina = med('m1', 'Amoxicilina', range([9, 30], [10, 6]), [8, 16])
const paracetamol = med('m2', 'Paracetamol', range([9, 30], [10, 2]), [12])

type Props = { medications?: Medication[]; today?: string; variant?: 'phone' | 'desktop' }

/** Stands in for the detail page (specs/023): it owns the chosen day, starting where the page does, and hears `onSelect`. */
function Page({ onSelect, ...p }: Props & { onSelect: (day: string) => void }) {
  const medications = p.medications ?? [amoxicilina, paracetamol]
  const today = p.today ?? '2026-09-30'
  const [selected, setSelected] = useState(() => initialDay(numbered(medications), today))
  return (
    <TreatmentCalendar
      variant="desktop"
      {...p}
      meds={numbered(medications)}
      today={today}
      selected={selected}
      onSelect={(d) => {
        setSelected(d)
        onSelect(d)
      }}
    />
  )
}

function renderCalendar(props: Props = {}) {
  const onSelect = vi.fn()
  const result = render(<Page {...props} onSelect={onSelect} />)
  return { ...result, onSelect, rerenderWith: (p: Props) => result.rerender(<Page {...props} {...p} onSelect={onSelect} />) }
}

const day = (name: string | RegExp) => screen.getByRole('button', { name })
/** The cell of a day: the button and, beside it, its labels (spec 104). */
const cell = (name: string | RegExp) => day(name).parentElement as HTMLElement

describe('TreatmentCalendar (specs/019)', () => {
  it('is one calendar for the consultation, with a legend of its medications in order', () => {
    renderCalendar()

    expect(screen.getAllByRole('region', { name: 'Calendario del tratamiento' })).toHaveLength(1)
    const legend = screen.getByRole('list', { name: 'Medicamentos del calendario' })
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1 Amoxicilina', '2 Paracetamol'])
    expect(screen.getByText('Septiembre 2026')).toBeInTheDocument()
  })

  it('marks every day of each range with its number — both on a shared day — and no day outside it', () => {
    renderCalendar()

    expect(day('30 de septiembre, hoy, elegido, inicio de Amoxicilina y Paracetamol · 1 Amoxicilina (sin dar), 2 Paracetamol (sin dar)')).toBeInTheDocument()
    // The day before the treatment is plain.
    expect(day('29 de septiembre')).toBeInTheDocument()
    // Another month, only the longer medication.
    expect(screen.queryByRole('button', { name: /1 de octubre/ })).not.toBeInTheDocument() // not on this month's grid
  })

  it('pages through the months of the treatment and no further', async () => {
    const user = userEvent.setup()
    renderCalendar()
    const previous = screen.getByRole('button', { name: 'Mes anterior' })
    const next = screen.getByRole('button', { name: 'Mes siguiente' })
    expect(previous).toBeDisabled()

    await user.click(next)

    expect(screen.getByText('Octubre 2026')).toBeInTheDocument()
    expect(next).toBeDisabled()
    expect(day('1 de octubre · 1 Amoxicilina (sin dar), 2 Paracetamol (sin dar)')).toBeInTheDocument() // in the middle of both
    expect(day('2 de octubre, fin de Paracetamol · 1 Amoxicilina (sin dar), 2 Paracetamol (sin dar)')).toBeInTheDocument()
    expect(day('3 de octubre · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
    expect(day('6 de octubre, fin de Amoxicilina · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
    expect(day('7 de octubre')).toBeInTheDocument() // past the end: no mark
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }))
    expect(screen.getByText('Septiembre 2026')).toBeInTheDocument()
  })

  it('has no arrows on the web when the treatment is inside one month (the design draws none)', () => {
    renderCalendar({ medications: [med('m1', 'Amoxicilina', range([10, 1], [10, 3]))], today: '2026-10-02' })

    expect(screen.queryByRole('button', { name: 'Mes anterior' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mes siguiente' })).not.toBeInTheDocument()
    expect(screen.getByText('Octubre 2026')).toBeInTheDocument()
  })

  it('starts on today when it is inside the treatment, with today marked', () => {
    renderCalendar({ today: '2026-10-01' })

    expect(screen.getByText('Octubre 2026')).toBeInTheDocument()
    const today = day(/^1 de octubre/)
    expect(today).toHaveAttribute('aria-current', 'date')
    expect(today).toHaveAttribute('aria-pressed', 'true')
  })

  it('marks today with a thin ink ring while another day is chosen, and not when it is the chosen one', async () => {
    const user = userEvent.setup()
    renderCalendar({ today: '2026-10-01' })
    // Today is the chosen day: the dark cell with the cyan ring is its mark, no extra ring.
    expect(day(/^1 de octubre/).className).not.toContain('ring-ink')

    await user.click(day(/^2 de octubre/))

    expect(day(/^1 de octubre/).className).toContain('ring-ink')
    expect(day(/^1 de octubre/)).toHaveAttribute('aria-current', 'date')
    expect(day(/^2 de octubre/).className).not.toContain('ring-ink')
  })

  it('marks today even when it is a day outside the treatment', () => {
    renderCalendar({ today: '2026-09-29' })

    expect(day('29 de septiembre').className).toContain('ring-ink')
    expect(day('28 de septiembre').className).not.toContain('ring-ink')
  })

  it('starts on the first day when today is outside the treatment', () => {
    renderCalendar({ today: '2026-12-25' })

    expect(screen.getByText('Septiembre 2026')).toBeInTheDocument()
    expect(day(/^30 de septiembre/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('tapping a day selects it and tells the page, which is who shows its doses (specs/023)', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderCalendar({ today: '2026-12-25' })

    await user.click(day('15 de septiembre'))

    expect(onSelect).toHaveBeenCalledWith('2026-09-15')
    expect(day(/^15 de septiembre/)).toHaveAttribute('aria-pressed', 'true')
    expect(day(/^30 de septiembre/)).toHaveAttribute('aria-pressed', 'false')
  })

  it('does not list doses under the calendar any more: no heading, no list, no chips', () => {
    renderCalendar({ today: '2026-09-30' })

    expect(screen.queryByRole('list', { name: 'Tomas del día' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Tomas de/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /toma de \d\d:\d\d$|, 08:00$/i })).not.toBeInTheDocument()
  })

  it('a day outside every range can be chosen too (the cards then say there are no doses)', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderCalendar({ today: '2026-12-25' })

    await user.click(day('29 de septiembre'))

    expect(onSelect).toHaveBeenCalledWith('2026-09-29')
    expect(day(/^29 de septiembre/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('paging through months does not choose another day', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderCalendar({ today: '2026-09-30' })

    await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))

    expect(screen.getByText('Octubre 2026')).toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }))
    expect(day(/^30 de septiembre/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('a treatment ended early stops marking the days after the day it ended', () => {
    const ended = med('m1', 'Amoxicilina', range([9, 30], [10, 6]), [8], at(10, 1, 9))
    renderCalendar({ medications: [ended], today: '2026-10-01' })

    // Its last day with a dose that was not canceled, and nothing after it.
    expect(day('1 de octubre, hoy, elegido, fin de Amoxicilina (finalizado) · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
    expect(day('2 de octubre')).toBeInTheDocument()
    expect(day('6 de octubre')).toBeInTheDocument()
  })

  const dots = (name: string) => [...day(name).querySelectorAll('span[class*="rounded-full"]')]

  it('draws one dot per medication that has doses that day: a ring of its color, filled only when they were all given (specs/022)', () => {
    const given = med('m1', 'Amoxicilina', range([10, 1], [10, 3]))
    given.doses = given.doses.map((d, i) => (i === 0 ? { ...d, taken: true, status: 'taken' as const } : d))
    renderCalendar({ medications: [given, med('m2', 'Paracetamol', range([10, 1], [10, 3]))], today: '2026-10-03' })

    // Day 1: Amoxicilina's only dose was given (filled), Paracetamol's was not (empty).
    const [a, b] = dots('1 de octubre, inicio de Amoxicilina y Paracetamol · 1 Amoxicilina (dada), 2 Paracetamol (sin dar)')
    expect(a).toHaveClass('border-med-1', 'bg-med-1')
    expect(b).toHaveClass('border-med-2', 'bg-transparent')
    // Day 2: neither was given.
    const [c, d] = dots('2 de octubre · 1 Amoxicilina (sin dar), 2 Paracetamol (sin dar)')
    expect(c).toHaveClass('border-med-1', 'bg-transparent')
    expect(d).toHaveClass('border-med-2', 'bg-transparent')
  })

  it('a day with several doses of a medication is filled only when every one was given', () => {
    const twice = med('m1', 'Amoxicilina', [[10, 1], [10, 2]], [8, 16])
    twice.doses[0] = { ...twice.doses[0], taken: true, status: 'taken' }
    renderCalendar({ medications: [twice], today: '2026-10-02' })

    expect(dots('1 de octubre, inicio de Amoxicilina · 1 Amoxicilina (sin dar)')[0]).toHaveClass('bg-transparent')
  })

  it('keeps each dot in its own place: a medication with no dose that day leaves its slot empty', () => {
    const first = med('m1', 'Amoxicilina', [[10, 1]])
    const second = med('m2', 'Paracetamol', [[10, 2]])
    const third = med('m3', 'Ibuprofeno', [[10, 1]])
    renderCalendar({ medications: [first, second, third], today: '2026-10-02' })

    // Day 1: 1 and 3 have doses, 2 doesn't: three slots, the middle one without a dot.
    const slots = [...day('1 de octubre, inicio y fin de Amoxicilina y Ibuprofeno · 1 Amoxicilina (sin dar), 3 Ibuprofeno (sin dar)').querySelector('span[aria-hidden="true"]')!.children]
    expect(slots).toHaveLength(3)
    expect(slots[0]).toHaveClass('border-med-1')
    expect(slots[1]).not.toHaveClass('border-2')
    expect(slots[2]).toHaveClass('border-med-3')
  })

  it('the chosen day is dark with cyan dots; the days outside the treatment are plain numbers', () => {
    renderCalendar({ medications: [med('m1', 'Amoxicilina', range([10, 1], [10, 3]))], today: '2026-10-02' })

    const chosen = day('2 de octubre, hoy, elegido · 1 Amoxicilina (sin dar)')
    expect(chosen).toHaveClass('bg-band', 'ring-bright')
    expect(dots('2 de octubre, hoy, elegido · 1 Amoxicilina (sin dar)')[0]).toHaveClass('border-hint-border')
    const outside = day('5 de octubre')
    expect(outside).not.toHaveClass('bg-hint')
    expect(outside.querySelector('span[aria-hidden="true"]')).toBeNull()
    expect(day('1 de octubre, inicio de Amoxicilina · 1 Amoxicilina (sin dar)')).toHaveClass('bg-hint', 'border-hint-edge')
  })

  it('puts four to six medications on two rows of dots', () => {
    const many = Array.from({ length: 5 }, (_, i) => med(`m${i}`, `Medicina ${i + 1}`, [[10, 1]]))
    renderCalendar({ medications: many, today: '2026-10-01' })

    const grid = day(/^1 de octubre/).querySelector('span[aria-hidden="true"]') as HTMLElement
    expect(grid.children).toHaveLength(5)
    expect(grid.style.gridTemplateColumns).toBe('repeat(3, max-content)')
  })

  it('a day in between with no dose (every 48 h) has no mark at all', () => {
    const everyOtherDay = med('m1', 'Amoxicilina', [[10, 1], [10, 3]])
    renderCalendar({ medications: [everyOtherDay], today: '2026-10-01' })

    expect(day('1 de octubre, hoy, elegido, inicio de Amoxicilina · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
    expect(day('2 de octubre')).toBeInTheDocument()
    expect(day('3 de octubre, fin de Amoxicilina · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
  })

  it('an extension (doses added at the end) moves the last day', () => {
    const base = med('m1', 'Amoxicilina', range([10, 1], [10, 2]))
    const extended: Medication = {
      ...base,
      doses: [...base.doses, { id: 'added', scheduledAt: at(10, 4, 8), taken: false, status: 'pending' }],
    }
    const { rerenderWith } = renderCalendar({ medications: [base], today: '2026-10-01' })
    expect(day('2 de octubre, fin de Amoxicilina · 1 Amoxicilina (sin dar)')).toBeInTheDocument()

    rerenderWith({ medications: [extended] })

    expect(day('2 de octubre · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
    expect(day('4 de octubre, fin de Amoxicilina · 1 Amoxicilina (sin dar)')).toBeInTheDocument()
  })

  it('draws nothing when no medication has a day to show', () => {
    const { container } = renderCalendar({ medications: [med('m1', 'Amoxicilina', [])] })
    expect(container).toBeEmptyDOMElement()
  })

  it('numbers past the sixth medication keep counting while the colors start over', () => {
    const many = Array.from({ length: 7 }, (_, i) => med(`m${i}`, `Medicina ${i + 1}`, [[10, 1]]))
    renderCalendar({ medications: many, today: '2026-10-01' })

    const legend = screen.getByRole('list', { name: 'Medicamentos del calendario' })
    const numbers = within(legend).getAllByRole('listitem').map((li) => li.firstElementChild!)
    expect(numbers.map((n) => n.textContent?.trim())).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    expect(numbers[0]).toHaveClass('bg-med-1')
    expect(numbers[5]).toHaveClass('bg-med-6')
    expect(numbers[6]).toHaveClass('bg-med-1')
    expect(day(/^1 de octubre, hoy, elegido, inicio y fin de Medicina 1, Medicina 2, Medicina 3/)).toBeInTheDocument()
  })

  it('keeps the chosen day when the detail is refreshed', async () => {
    const user = userEvent.setup()
    const { rerenderWith } = renderCalendar({ today: '2026-12-25' })
    await user.click(day('29 de septiembre'))

    rerenderWith({ medications: [{ ...amoxicilina }, { ...paracetamol }] })

    expect(day(/^29 de septiembre/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('has its own sizes on the web (a taller day) than on the phone: a row with one label is 73 / 76 px (spec 104)', () => {
    const phone = renderCalendar({ variant: 'phone' })
    expect(cell(/^30 de septiembre/)).toHaveStyle({ height: '73px' })
    phone.unmount()

    renderCalendar()
    expect(cell(/^30 de septiembre/)).toHaveStyle({ height: '76px' })
  })

  describe('start and end labels (spec 104)', () => {
    it('gives every pill of a row the height of its busiest day, row by row', () => {
      renderCalendar({ today: '2026-09-30' })

      expect(cell(/^1 de septiembre/)).toHaveStyle({ height: '60px' }) // first row: no labels
      expect(cell(/^30 de septiembre/)).toHaveStyle({ height: '76px' }) // its row has the start label
      expect(cell(/^29 de septiembre/)).toHaveStyle({ height: '76px' }) // same row, plain day
    })

    it('seven medications need a third row of dots: the row grows 12 px and the label is the word alone', () => {
      const many = Array.from({ length: 7 }, (_, i) => med(`m${i}`, `Medicina ${i + 1}`, [[10, 1]]))
      renderCalendar({ medications: many, today: '2026-10-01' })

      expect(cell(/^1 de octubre/)).toHaveStyle({ height: '88px' }) // 76 with one label + 12
      expect(within(cell(/^1 de octubre/)).getByText('Un día')).toBeInTheDocument()
    })

    it('draws «Inicio 1·2» on the web and «Inicio» on the phone, hidden from the screen reader', () => {
      const web = renderCalendar()
      expect(within(cell(/^30 de septiembre/)).getByText('Inicio 1·2')).toBeInTheDocument()
      expect(within(cell(/^30 de septiembre/)).getByText('Inicio 1·2').parentElement).toHaveAttribute('aria-hidden', 'true')
      web.unmount()

      renderCalendar({ variant: 'phone' })
      expect(within(cell(/^30 de septiembre/)).getByText('Inicio')).toBeInTheDocument()
    })

    it('stacks two labels the same day and makes the row 97 px on the web', () => {
      const a = med('a', 'Amoxicilina', range([10, 1], [10, 2]))
      const b = med('b', 'Paracetamol', range([10, 2], [10, 4]))
      renderCalendar({ medications: [a, b], today: '2026-10-02' })

      const pill = cell(/^2 de octubre/)
      expect(within(pill).getByText('Fin 1')).toBeInTheDocument()
      expect(within(pill).getByText('Inicio 2')).toBeInTheDocument()
      expect(pill).toHaveStyle({ height: '97px' })
      expect(cell(/^1 de octubre/)).toHaveStyle({ height: '97px' })
    })

    it('the end of an ended treatment on a day without doses is a pill with its label and no dot', () => {
      const ended = med('m1', 'Loratadina', range([10, 19], [10, 21]), [8], at(10, 20, 7))
      renderCalendar({ medications: [ended], today: '2026-10-19' })

      const end = day('20 de octubre, fin de Loratadina (finalizado)')
      expect(within(end.parentElement!).getByText('Fin 1')).toBeInTheDocument()
      expect(end.querySelectorAll('span[class*="rounded-full"]')).toHaveLength(0)
      expect(end).toHaveClass('bg-hint')
      expect(day('21 de octubre')).not.toHaveClass('bg-hint')
    })

    it('puts the ring on the labels of the chosen day only', () => {
      const a = med('a', 'Amoxicilina', range([10, 1], [10, 3]))
      renderCalendar({ medications: [a], today: '2026-10-01' })

      expect(within(cell(/^1 de octubre/)).getByText('Inicio 1').className).toContain('hint-border')
      expect(within(cell(/^3 de octubre/)).getByText('Fin 1').className).not.toContain('hint-border')
    })

    it('a day stays one button: the labels are not buttons and say nothing apart', () => {
      const a = med('a', 'Amoxicilina', range([10, 1], [10, 3]))
      renderCalendar({ medications: [a], today: '2026-10-01' })

      const pill = day(/^1 de octubre/)
      expect(within(pill.parentElement!).getAllByRole('button')).toEqual([pill])
      expect(pill).toHaveAttribute('aria-pressed', 'true')
      expect(pill).toHaveAttribute('aria-current', 'date')
      // axe compares the visible text of a button with its name: the labels are outside it, hidden and let taps through.
      expect(pill.textContent).toBe('1')
      const labels = within(pill.parentElement!).getByText('Inicio 1').parentElement!
      expect(labels).toHaveAttribute('aria-hidden', 'true')
      expect(labels).toHaveClass('pointer-events-none')
    })
  })

  it('keeps a 44 px touch area on the arrows in both designs', () => {
    const phone = renderCalendar({ variant: 'phone' })
    expect(screen.getByRole('button', { name: 'Semana siguiente' }).className).toContain('min-h-11')
    phone.unmount()

    renderCalendar()
    expect(screen.getByRole('button', { name: 'Mes anterior' }).className).toContain('min-w-11')
  })
})

describe('TreatmentCalendar on the phone: a week that opens to the month (specs/056)', () => {
  it('starts on the week of the chosen day, Monday to Sunday, and steps a week at a time inside the treatment', async () => {
    const user = userEvent.setup()
    renderCalendar({ variant: 'phone', today: '2026-10-01' })

    expect(screen.getByText('28 sep – 4 oct')).toBeInTheDocument()
    expect(day(/^1 de octubre/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^5 de octubre/ })).not.toBeInTheDocument()
    // The treatment runs from 30 sep to 6 oct: one week before is out, one after is the last.
    expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(screen.getByText('5 oct – 11 oct')).toBeInTheDocument()
    expect(day(/^6 de octubre/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Semana siguiente' })).toBeDisabled()
    // Paging never chooses another day.
    expect(screen.queryByRole('button', { pressed: true })).not.toBeInTheDocument()
  })

  it('«Ver mes» opens the month and «Ver semana» goes back to the chosen day’s week', async () => {
    const user = userEvent.setup()
    renderCalendar({ variant: 'phone', today: '2026-10-01' })

    const toggle = screen.getByRole('button', { name: 'Ver mes' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(screen.getByText('Octubre 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver semana' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Ver semana' }))
    expect(screen.getByText('28 sep – 4 oct')).toBeInTheDocument()
  })

  it('has no legend on the phone: each medication card carries its number and color', () => {
    renderCalendar({ variant: 'phone' })
    expect(screen.queryByRole('list', { name: 'Medicamentos del calendario' })).not.toBeInTheDocument()
  })
})
