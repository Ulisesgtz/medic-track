import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SAMPLE_CHILDREN } from '../../content/sampleChildren.ts'
import { ChildPicker } from './ChildPicker.tsx'

const draw = () => render(<ChildPicker intro={<h2>Título</h2>} />)
const card = (name: string) => screen.getByRole('heading', { level: 3, name }).closest('[data-card]') as HTMLElement

describe('ChildPicker', () => {
  it('es un grupo de tres botones de opción con Mateo elegido y sin recuerdo del navegador', () => {
    draw()
    expect(screen.getByRole('group', { name: 'Hijo del ejemplo' })).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios.map((radio) => radio.closest('label')?.textContent)).toEqual(['Mateo', 'Sofía', 'Leo'])
    expect(radios.map((radio) => (radio as HTMLInputElement).checked)).toEqual([true, false, false])
    expect(new Set(radios.map((radio) => radio.getAttribute('name'))).size).toBe(1)
    for (const radio of radios) expect(radio).toHaveAttribute('autocomplete', 'off')
  })

  it('elegir con el ratón marca ese hijo', async () => {
    draw()
    await userEvent.click(screen.getByRole('radio', { name: 'Sofía' }))
    expect(screen.getByRole('radio', { name: 'Sofía' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Mateo' })).not.toBeChecked()
  })

  it('las tres fichas están en el HTML con sus datos, en una región que se anuncia', () => {
    const { container } = draw()
    for (const child of SAMPLE_CHILDREN) {
      for (const text of [child.age, child.lastVaccine, child.lastMeasure, child.allergies, child.lastVisit]) expect(card(child.name)).toHaveTextContent(text)
    }
    expect(container.querySelector('[aria-live="polite"]')?.querySelectorAll('[data-card]')).toHaveLength(3)
  })

  it('cada ficha se muestra con CSS según el elegido; sin `:has()` se ve la de Mateo', () => {
    draw()
    expect(card('Mateo')).toHaveClass('flex', 'group-has-[#hijo-sofia:checked]/picker:hidden', 'group-has-[#hijo-leo:checked]/picker:hidden')
    expect(card('Sofía')).toHaveClass('hidden', 'group-has-[#hijo-sofia:checked]/picker:flex')
    expect(card('Leo')).toHaveClass('hidden', 'group-has-[#hijo-leo:checked]/picker:flex')
  })

  it('el elegido se distingue por el borde además del color, y el foco va separado del borde', () => {
    draw()
    const label = screen.getByRole('radio', { name: 'Mateo' }).closest('label') as HTMLElement
    expect(label).toHaveClass('border-4', 'has-checked:border-ink', 'has-checked:bg-bright', 'has-focus-visible:outline-4', 'has-focus-visible:outline-offset-4')
  })
})
