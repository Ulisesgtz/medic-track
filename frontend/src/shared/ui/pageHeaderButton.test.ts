import { describe, expect, it } from 'vitest'
import { pageHeaderButton } from './pageHeaderButton'

describe('pageHeaderButton', () => {
  it('writes the primary button at 16 px, or at 17 px when large', () => {
    expect(pageHeaderButton('primary', 'phone')).toContain('text-[16px]')
    const large = pageHeaderButton('primary', 'desktop', { large: true })
    expect(large).toContain('text-[17px]')
    expect(large).not.toContain('text-[16px]')
  })

  it('makes the phone button taller on request', () => {
    expect(pageHeaderButton('primary', 'phone', { tall: true })).toContain('min-h-[52px]')
    expect(pageHeaderButton('primary', 'phone')).toContain('min-h-12')
  })
})
