import { describe, expect, it } from 'vitest'
import { markLabel, NOTICE } from './doseNoticeText'

function allTexts(): string[] {
  return Object.values(NOTICE).flatMap((value) => (typeof value === 'function' ? [value('08:02'), value('Luis', '08:01'), value('', '08:01')] : [value]))
}

describe('doseNoticeText', () => {
  it('never reproaches or gives orders (Principio I)', () => {
    for (const text of allTexts()) {
      expect(text.toLowerCase()).not.toMatch(/olvid|tarde|debes|atrasad|falt|no tomaste/)
    }
  })

  it('names the button after what it does', () => {
    expect(markLabel('activity')).toBe('Realizado')
    expect(markLabel('medication')).toBe('Tomada')
    expect(markLabel('supplement')).toBe('Tomada')
    expect(markLabel(undefined)).toBe('Tomada')
  })

  it('says who marked it, with or without a name', () => {
    expect(NOTICE.markedAt('08:02')).toBe('Marcada a las 08:02')
    expect(NOTICE.markedBy('Luis', '08:01')).toBe('Ya está marcada · por Luis, 08:01')
    expect(NOTICE.markedBy('', '08:01')).toBe('Ya está marcada · 08:01')
  })
})
