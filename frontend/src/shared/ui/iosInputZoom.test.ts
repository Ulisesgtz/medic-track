import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf8')

// bugfix/089: iOS Safari zooms in when a field with text under 16px gets focus, and the installed PWA keeps the zoom.
describe('iOS input zoom guard', () => {
  it('index.css keeps fields at 16px or more on iOS, outside any @layer', () => {
    const rule = /@supports \(-webkit-touch-callout: none\) \{\s*input,\s*select,\s*textarea \{\s*font-size: max\(16px, 1em\);\s*\}\s*\}/
    expect(css).toMatch(rule)
    const before = css.slice(0, css.search(rule))
    const opens = (before.match(/\{/g) ?? []).length
    const closes = (before.match(/\}/g) ?? []).length
    expect(opens).toBe(closes)
  })
})
