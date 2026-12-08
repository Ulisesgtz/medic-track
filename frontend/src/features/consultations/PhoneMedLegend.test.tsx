import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { PhoneMedLegend } from './PhoneMedLegend'
import { numbered } from './treatmentDays'
import type { Medication } from './types'

const at = (day: number, hour: number) => new Date(2026, 9, day, hour).toISOString()
const med = (name: string, days: number[], endedAt: string | null = null): Medication => ({
  id: name,
  name,
  frequencyHours: 24,
  durationDays: days.length,
  startTime: null,
  endedAt,
  extendableDoses: 0,
  extensions: [],
  doses: days.map((d) => ({
    id: `${name}${d}`,
    scheduledAt: at(d, 8),
    taken: false,
    status: endedAt && new Date(at(d, 8)) > new Date(endedAt) ? ('canceled' as const) : ('pending' as const),
  })),
})

describe('PhoneMedLegend (spec 104)', () => {
  it('lists the medications in two columns, numbered, with the color of each', () => {
    render(<PhoneMedLegend meds={numbered([med('Amoxicilina', [19, 20]), med('Paracetamol', [19, 20])])} />)
    const list = screen.getByRole('list', { name: 'Medicamentos del calendario' })
    expect(list.className).toContain('grid-cols-2')
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual(['1 Amoxicilina', '2 Paracetamol'])
    expect(items[1].querySelector('span[class*="rounded-full"]')).toHaveClass('bg-med-2')
  })

  it('says when an ended treatment ended, and only for that one', () => {
    render(<PhoneMedLegend meds={numbered([med('Amoxicilina', [19, 20]), med('Loratadina', [19, 20, 21], at(20, 9))])} />)
    expect(screen.getAllByText(/finalizado el/)).toHaveLength(1)
    expect(screen.getByText('finalizado el 20 oct')).toBeInTheDocument()
  })

  it('says nothing for one ended before its first dose: it has no range', () => {
    render(<PhoneMedLegend meds={numbered([med('Zinc', [21], at(19, 9))])} />)
    expect(screen.queryByText(/finalizado el/)).not.toBeInTheDocument()
  })
})
