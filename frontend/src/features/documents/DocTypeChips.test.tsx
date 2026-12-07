import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocTypeChips } from './DocTypeChips'
import { FileTile } from './FileTile'
import { TYPE_NAMES, TYPE_ORDER } from './documentText'
import type { DocumentType } from './types'

function Harness({ initial = '' }: { initial?: DocumentType | '' }) {
  const [value, setValue] = useState<DocumentType | ''>(initial)
  return <DocTypeChips value={value} onChange={setValue} />
}

describe('DocTypeChips', () => {
  it('draws the six types as radios with only one in the tab order', () => {
    render(<Harness />)
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(TYPE_ORDER.map((t) => TYPE_NAMES[t]))
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1)
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
  })

  it('chooses with a tap and marks it in the action blue', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('radio', { name: TYPE_NAMES.imaging }))
    const chosen = screen.getByRole('radio', { name: TYPE_NAMES.imaging })
    expect(chosen).toHaveAttribute('aria-checked', 'true')
    expect(chosen.className).toContain('bg-action')
    expect(chosen.tabIndex).toBe(0)
  })

  it('moves the choice with the arrows, around the ends', async () => {
    render(<Harness initial="lab_test" />)
    screen.getByRole('radio', { name: TYPE_NAMES.lab_test }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: TYPE_NAMES.imaging })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('radio', { name: TYPE_NAMES.imaging })).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('radio', { name: TYPE_NAMES.other })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('radio', { name: TYPE_NAMES.lab_test })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getByRole('radio', { name: TYPE_NAMES.other })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await userEvent.keyboard('a')
    expect(screen.getByRole('radio', { name: TYPE_NAMES.other })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })

  it('shows the red border when invalid', () => {
    render(<DocTypeChips value="" onChange={() => {}} invalid />)
    expect(screen.getAllByRole('radio')[0].className).toContain('border-error')
  })
})

describe('FileTile', () => {
  it('writes PDF for a pdf and draws a mark for a photo', () => {
    const { container, rerender } = render(<FileTile kind="pdf" />)
    expect(container.textContent).toBe('PDF')
    rerender(<FileTile kind="jpeg" />)
    expect(container.textContent).toBe('')
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
