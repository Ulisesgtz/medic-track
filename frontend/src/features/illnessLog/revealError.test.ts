import { describe, expect, it, vi } from 'vitest'
import { revealFirstError } from './revealError'

describe('revealFirstError', () => {
  it('scrolls to the middle and focuses the first error line', () => {
    document.body.innerHTML = '<p role="alert" tabindex="-1" id="a">uno</p><p role="alert" tabindex="-1" id="b">dos</p>'
    const first = document.getElementById('a')!
    first.scrollIntoView = vi.fn()
    revealFirstError()
    expect(first.scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    expect(first).toHaveFocus()
  })

  it('does nothing when there is no error, and tolerates a browser without scrollIntoView', () => {
    document.body.innerHTML = '<p>nada</p>'
    expect(() => revealFirstError()).not.toThrow()
    document.body.innerHTML = '<p role="alert" tabindex="-1" id="c">x</p>'
    const el = document.getElementById('c')!
    ;(el as { scrollIntoView?: unknown }).scrollIntoView = undefined
    revealFirstError()
    expect(el).toHaveFocus()
  })
})
