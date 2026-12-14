import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

const confirmButton = (tone: 'danger' | 'ink' | 'confirmed') => {
  render(
    <ConfirmDialog
      title="Quitar"
      body="Se quita."
      confirmLabel="Quitar ahora"
      busyLabel="Quitando…"
      tone={tone}
      busy={false}
      error={null}
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
      opener={createRef<HTMLElement>()}
    />,
  )
  return screen.getByRole('button', { name: 'Quitar ahora' })
}

// Spec 107: the text over each fill is its own token, so the dark theme can change the error fill (light pink) without white on it.
describe('ConfirmDialog confirm button', () => {
  it('danger: error fill with on-error text', () => {
    expect(confirmButton('danger')).toHaveClass('bg-error', 'text-on-error')
  })
  it('ink: band fill with white text', () => {
    expect(confirmButton('ink')).toHaveClass('bg-band', 'text-white')
  })
  it('confirmed: green fill with white text', () => {
    expect(confirmButton('confirmed')).toHaveClass('bg-confirmed', 'text-white')
  })
})
