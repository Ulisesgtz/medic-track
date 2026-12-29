import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MarkedText } from './MarkedText'
import { markedName } from './markedName'

describe('markedName', () => {
  it('keeps the fixed name when the dose is not marked', () => {
    expect(markedName('Marcar Amoxicilina de las 08:00', null)).toBe('Marcar Amoxicilina de las 08:00')
  })

  it('adds the visible text after the fixed name when it is marked', () => {
    expect(markedName('Marcar Amoxicilina de las 08:00', '12:07')).toBe('Marcar Amoxicilina de las 08:00, 12:07')
    expect(markedName('Marcar X', 'por Rosa, 08:05')).toBe('Marcar X, por Rosa, 08:05')
  })
})

describe('MarkedText', () => {
  it('hides the tick from assistive technology and keeps it visible', () => {
    const { container } = render(<MarkedText text="12:07" />)
    const tick = container.querySelector('[aria-hidden]')
    expect(tick).toHaveAttribute('aria-hidden', 'true')
    expect(tick).toHaveTextContent('✓')
    expect(container).toHaveTextContent('✓ 12:07')
    expect(screen.queryByText('12:07', { exact: false })).not.toBeNull()
  })
  it('is one run of text inside a flex container, so the space after the tick is not lost', () => {
    const { container } = render(
      <button style={{ display: 'inline-flex' }}>
        <MarkedText text="06:10" />
      </button>,
    )
    const button = container.querySelector('button')!
    expect(button.childNodes).toHaveLength(1)
    expect(button.firstChild?.textContent).toBe('✓ 06:10')
  })
})
