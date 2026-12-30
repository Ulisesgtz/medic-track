import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import { useDialogKeyboard } from './useDialogKeyboard'

function Harness({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  useDialogKeyboard(dialog, first, opener, false, onClose)
  return (
    <>
      <button ref={opener}>fuera antes</button>
      <div ref={dialog} role="dialog" aria-label="Diálogo">
        <button ref={first}>uno</button>
        <input aria-label="dos" />
        <button>tres</button>
      </div>
      <button>fuera después</button>
    </>
  )
}

describe('useDialogKeyboard', () => {
  it('starts on the first control, keeps Tab and Shift+Tab inside, and Escape closes', async () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    const user = userEvent.setup()
    expect(screen.getByRole('button', { name: 'uno' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'tres' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'uno' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('brings focus that fell outside back in: Tab to the first control, Shift+Tab to the last', async () => {
    render(<Harness onClose={vi.fn()} />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'fuera después' }).focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'uno' })).toHaveFocus()
    screen.getByRole('button', { name: 'fuera antes' }).focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'tres' })).toHaveFocus()
    ;(document.activeElement as HTMLElement).blur()
    await user.tab()
    expect(screen.getByRole('button', { name: 'uno' })).toHaveFocus()
  })
})

function Roving() {
  const dialog = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  useDialogKeyboard(dialog, first, opener, false, () => {})
  return (
    <div ref={dialog} role="dialog" aria-label="Grupo">
      <button tabIndex={-1}>palabra uno</button>
      <button ref={first}>palabra dos</button>
      <button>listo</button>
      <button tabIndex={-1}>palabra tres</button>
    </div>
  )
}

describe('useDialogKeyboard with a group of one tab stop', () => {
  it('does not count the controls the Tab key skips as the edges of the dialog', async () => {
    render(<Roving />)
    const user = userEvent.setup()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'listo' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'palabra dos' })).toHaveFocus()
  })
})
