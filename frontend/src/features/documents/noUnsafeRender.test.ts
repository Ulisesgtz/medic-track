import { describe, it, expect } from 'vitest'

// specs/103 (D7, D8): what the family uploads is never drawn inside the app. A file opens with the device's own viewer (a `blob:` the
// browser downloads) and a link opens in another tab; nothing the family wrote becomes markup, and nothing is embedded.
const files = import.meta.glob('./*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const UNSAFE = /dangerouslySetInnerHTML|<iframe|<embed|<object|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\(/g

describe('the documents never draw what was uploaded', () => {
  it('uses no raw HTML, iframe, embed or object', () => {
    const sources = Object.entries(files).filter(([path]) => !/\.test\./.test(path))
    const offenders = sources.flatMap(([path, source]) => (source.match(UNSAFE) ?? []).map((hit) => `${path}: ${hit}`))

    expect(sources.length).toBeGreaterThan(15)
    expect(offenders).toEqual([])
  })

  it('the check sees one when there is one', () => {
    expect('<div dangerouslySetInnerHTML={{ __html: x }} />'.match(UNSAFE)).toEqual(['dangerouslySetInnerHTML'])
    expect('<iframe src={u} />'.match(UNSAFE)).toEqual(['<iframe'])
  })
})
