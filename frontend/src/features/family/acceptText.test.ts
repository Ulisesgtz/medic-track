import { describe, expect, it } from 'vitest'
import {
  CANCEL_LATER_NOTE,
  CANCEL_RENEWAL,
  CONTINUE,
  GO_TO_FAMILY,
  manualBefore,
  NOT_NOW,
  OWNER_HAS_GUESTS,
  renewalCanceled,
  renewingAfter,
  renewingBefore,
} from './acceptText'

const DATE = '12 mar 2027'

function everyText(): string[] {
  const a = renewingBefore('Ana', DATE)
  const c = renewingAfter('Ana', DATE)
  return [
    a.title, a.body, manualBefore('Ana'), OWNER_HAS_GUESTS.title, OWNER_HAS_GUESTS.body, GO_TO_FAMILY,
    c.title, c.body, CANCEL_RENEWAL, NOT_NOW, CONTINUE, renewalCanceled(DATE), CANCEL_LATER_NOTE,
  ]
}

describe('acceptText', () => {
  it('names the date and the family owner where the screen needs them', () => {
    expect(renewingBefore('Ana', DATE).body).toContain(DATE)
    expect(renewingBefore('Ana', DATE).body).toContain('familia de Ana')
    expect(manualBefore('Ana')).toContain('familia de Ana')
    expect(renewingAfter('Ana', DATE).title).toContain('Ana')
    expect(renewingAfter('Ana', DATE).body).toContain(DATE)
    expect(renewalCanceled(DATE)).toContain(DATE)
  })

  it('says that what was already paid is not refunded', () => {
    expect(renewingAfter('Ana', DATE).body).toContain('No hay reembolso')
  })

  it('never uses sales, guilt or exclamation wording', () => {
    const forbidden = [/pagas de más/i, /doble cobro/i, /desperdici/i, /ahorra/i, /aprovecha/i, /no pierdas/i, /¡/, /!/]
    for (const text of everyText()) {
      for (const word of forbidden) expect(text).not.toMatch(word)
    }
  })
})
