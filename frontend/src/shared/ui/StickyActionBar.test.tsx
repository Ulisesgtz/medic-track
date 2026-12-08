import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StickyActionBar } from './StickyActionBar'

describe('StickyActionBar', () => {
  it('on the phone pins the button to the bottom (sticky, not fixed), full width, over the safe area', () => {
    render(
      <StickyActionBar variant="phone">
        <button>Guardar suplemento</button>
      </StickyActionBar>,
    )
    const bar = screen.getByRole('button', { name: 'Guardar suplemento' }).parentElement!
    expect(bar).toHaveClass(
      'sticky',
      'bottom-0',
      'border-hint-edge',
      '[&>*]:w-full',
      '[&>*]:flex-none',
    )
    expect(bar).not.toHaveClass('fixed')
    expect(bar.style.paddingBottom).toContain('safe-area-inset-bottom')
  })

  it('on the web the button just goes at the end of the form', () => {
    render(
      <StickyActionBar variant="desktop">
        <button>Guardar</button>
      </StickyActionBar>,
    )
    expect(screen.getByRole('button', { name: 'Guardar' }).parentElement).not.toHaveClass('sticky')
  })

  it('in a row, the buttons sit side by side and the last one takes the rest', () => {
    render(
      <StickyActionBar variant="phone" row>
        <button>Cancelar</button>
        <button>Guardar</button>
      </StickyActionBar>,
    )
    const bar = screen.getByRole('button', { name: 'Guardar' }).parentElement!
    expect(bar).toHaveClass('sticky', 'bottom-0', 'flex', '[&>*:last-child]:flex-1')
    expect(bar.style.paddingBottom).toContain('safe-area-inset-bottom')
  })
})
