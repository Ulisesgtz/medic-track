import { describe, expect, it } from 'vitest'
import { fieldClass } from './doctorStyles'

describe('fieldClass', () => {
  it('gives an invalid field only the red 2 px border, never the normal one too', () => {
    const invalid = fieldClass(true).split(' ')
    expect(invalid).toContain('border-error')
    expect(invalid).toContain('border-2')
    expect(invalid).not.toContain('border-field-edge')
    expect(invalid).not.toContain('border-[1.5px]')
  })

  it('gives a valid field the normal border and no red', () => {
    const valid = fieldClass(false).split(' ')
    expect(valid).toContain('border-field-edge')
    expect(valid).not.toContain('border-error')
  })
})
