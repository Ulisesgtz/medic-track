import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { CalendarLegendCard } from './CalendarLegendCard'

describe('CalendarLegendCard (specs/022, 104)', () => {
  it('says how to read the calendar: dots, the pill, and the start / end / one-day labels', () => {
    render(<CalendarLegendCard />)

    const card = screen.getByRole('region', { name: 'Cómo leer el calendario' })
    expect(within(card).getByRole('heading', { level: 2 }).className).not.toContain('uppercase')
    const items = within(card).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual([
      'Punto relleno: dosis dada',
      'Punto vacío: dosis sin dar',
      'Píldora pálida: día dentro del tratamiento',
      'InicioInicio: el primer día del medicamento',
      'FinFin: el último día del medicamento',
      'Un díaUn día: empieza y termina el mismo día',
    ])
  })

  it('draws the label samples with the colors of the first, second and sixth medication', () => {
    render(<CalendarLegendCard />)
    const samples = ['Inicio', 'Fin', 'Un día'].map((t) => screen.getAllByText(t).find((e) => e.getAttribute('aria-hidden') === 'true')!)
    expect(samples.map((s) => [...s.classList].find((c) => c.startsWith('bg-med-')))).toEqual(['bg-med-1', 'bg-med-2', 'bg-med-6'])
  })

  it('explains the color, the numbers and the early end', () => {
    render(<CalendarLegendCard />)
    expect(screen.getByText(/El color de la etiqueta es el del medicamento\./)).toHaveTextContent(
      'Si finalizas un tratamiento antes, el fin queda en el día en que lo finalizaste.',
    )
  })

  it('does not call an empty dot "sin registrar": a dose still to come is empty too', () => {
    render(<CalendarLegendCard />)
    expect(screen.queryByText(/sin registrar/)).not.toBeInTheDocument()
  })

  it('records and never interprets (Principio I): none of the forbidden words', () => {
    render(<CalendarLegendCard />)
    const text = screen.getByRole('region').textContent!.normalize('NFD').replace(/\p{M}/gu, '')
    expect(text).not.toMatch(/\bdebes\b|atras|falta|\btoca\b|\btocan\b|%|felicid|bien hecho|excelente|\bcuidado\b|alerta|no tomada|pendiente|urgente|olvid/i)
  })
})
