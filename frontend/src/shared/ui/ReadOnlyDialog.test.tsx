import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReadOnlyDialog } from './ReadOnlyDialog'

function open(onClose = vi.fn()) {
  const opener = createRef<HTMLElement>()
  render(
    <ReadOnlyDialog title="Versión guardada" ariaLabel="Ver" closeLabel="Cerrar" variant="phone" opener={opener} onClose={onClose}>
      <p>contenido</p>
    </ReadOnlyDialog>,
  )
  return onClose
}

describe('ReadOnlyDialog', () => {
  it('focuses the close button, keeps Tab inside and closes with Escape or the button', async () => {
    const onClose = open()
    const user = userEvent.setup()
    const close = screen.getByRole('button', { name: 'Cerrar' })
    expect(close).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()
    await user.tab({ shift: true })
    expect(close).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(close)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
