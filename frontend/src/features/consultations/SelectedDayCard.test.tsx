import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { SelectedDayCard } from './SelectedDayCard'

describe('SelectedDayCard (spec 104)', () => {
  it('is a region named by its title, with a row per kind', () => {
    render(
      <SelectedDayCard
        title="Lunes 19 oct"
        desktop={false}
        rows={[
          { kind: 'start', text: '1 Amoxicilina, 2 Paracetamol y 3 Ambroxol' },
          { kind: 'end', text: '4 Loratadina (finalizado)' },
          { kind: 'one', text: '5 Zinc' },
        ]}
      />,
    )
    const card = screen.getByRole('region', { name: 'Lunes 19 oct' })
    expect(within(card).getByRole('heading', { level: 3, name: 'Lunes 19 oct' })).toBeInTheDocument()
    expect(card.textContent).toBe('Lunes 19 octInicio1 Amoxicilina, 2 Paracetamol y 3 AmbroxolFin4 Loratadina (finalizado)Un día5 Zinc')
    expect(card.className).not.toContain('max-w-[420px]')
  })

  it('says today in its title and caps its width on the web', () => {
    render(<SelectedDayCard title="Hoy · lunes 19 oct" desktop rows={[]} />)
    const card = screen.getByRole('region', { name: 'Hoy · lunes 19 oct' })
    expect(card.className).toContain('max-w-[420px]')
    expect(card.children).toHaveLength(1)
  })
})
