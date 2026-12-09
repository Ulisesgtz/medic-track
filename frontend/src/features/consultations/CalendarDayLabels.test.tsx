import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { CalendarDayLabels } from './CalendarDayLabels'
import type { DayLabel } from './treatmentDays'

const labels: DayLabel[] = [
  { kind: 'start', numbers: [1, 2] },
  { kind: 'end', numbers: [3] },
  { kind: 'one', numbers: [4] },
]

const stack = (container: HTMLElement) => container.firstElementChild as HTMLElement
const items = (container: HTMLElement) => Array.from(stack(container).children) as HTMLElement[]

describe('CalendarDayLabels (spec 104)', () => {
  it('is hidden from assistive technology: the name of the day already says it', () => {
    const { container } = render(<CalendarDayLabels labels={labels} desktop={false} selected={false} />)
    expect(stack(container)).toHaveAttribute('aria-hidden', 'true')
  })

  it('stacks one label per kind in the given order, with the phone words', () => {
    const { container } = render(<CalendarDayLabels labels={labels} desktop={false} selected={false} />)
    expect(items(container).map((e) => e.textContent)).toEqual(['Inicio', 'Fin', 'Un día'])
    expect(items(container)[0].className).toContain('h-[15px]')
  })

  it('adds the numbers and the taller size on the web', () => {
    const { container } = render(<CalendarDayLabels labels={labels} desktop selected={false} />)
    expect(items(container).map((e) => e.textContent)).toEqual(['Inicio 1·2', 'Fin 3', 'Un día 4'])
    expect(items(container)[0].className).toContain('h-[18px]')
  })

  it('paints one color or equal strips with the colors of the medications', () => {
    const { container } = render(<CalendarDayLabels labels={labels} desktop={false} selected={false} />)
    expect(items(container)[0].style.background).toContain('linear-gradient')
    expect(items(container)[0].style.background).toContain('var(--color-med-2)')
    expect(items(container)[1].style.background).toBe('var(--color-med-3)')
  })

  it('has the light ring only on the chosen day', () => {
    const plain = render(<CalendarDayLabels labels={labels} desktop={false} selected={false} />)
    expect(items(plain.container)[0].className).not.toContain('hint-border')
    const chosen = render(<CalendarDayLabels labels={labels} desktop={false} selected />)
    expect(items(chosen.container).every((e) => e.className.includes('shadow-[0_0_0_1.5px_var(--color-hint-border)]'))).toBe(true)
  })
})
