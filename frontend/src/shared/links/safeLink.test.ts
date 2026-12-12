import { describe, expect, it } from 'vitest'
import { MAX_LINK_LENGTH, parseLink } from './safeLink'

describe('parseLink', () => {
  it('accepts an https link, trims what was pasted and gives the real host in lower case without port', () => {
    expect(parseLink('  https://Imagenes.Hospital.example:8443/visor?id=1  ')).toEqual({
      ok: true,
      url: 'https://Imagenes.Hospital.example:8443/visor?id=1',
      host: 'imagenes.hospital.example',
    })
  })

  it('shows a domain with accents and one that imitates Latin letters in punycode', () => {
    expect(parseLink('https://Imágenes.example')).toMatchObject({ ok: true, host: 'xn--imgenes-iwa.example' })
    expect(parseLink('https://аpple.example')).toMatchObject({ ok: true, host: 'xn--pple-43d.example' }) // first letter is Cyrillic
  })

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,x'],
    ['http', 'http://x.example'],
    ['protocol relative', '//x.example'],
    ['no scheme', 'x.example/visor'],
    ['mailto', 'mailto:a@b.example'],
    ['opaque https', 'https:opaque'],
    ['user and password', 'https://a:b@x.example'],
    ['user only', 'https://a@x.example'],
    ['backslash', 'https://x\\@y.example'],
    ['a space inside', 'https://x.example/a b'],
    ['a tab', 'https://x.example/a\tb'],
    ['a line break', 'https://x.example/a\nb'],
    ['a zero width space', 'https://x.example/\u200b'],
    ['a control character', 'https://x.example/\u0007'],
    ['a line separator', 'https://x.example/a\u2028b'],
    ['an impossible port', 'https://x.example:99999999'],
    ['no host', 'https://'],
    ['an extra slash before the host', 'https:///x.example'],
  ])('refuses %s', (_name, raw) => {
    expect(parseLink(raw)).toEqual({ ok: false })
  })

  it('accepts exactly 2000 characters and refuses 2001', () => {
    const base = 'https://example.com/'
    expect(parseLink(base + 'a'.repeat(MAX_LINK_LENGTH - base.length)).ok).toBe(true)
    expect(parseLink(base + 'a'.repeat(MAX_LINK_LENGTH - base.length + 1)).ok).toBe(false)
  })

  it('accepts the scheme in any case', () => {
    expect(parseLink('HTTPS://x.example')).toMatchObject({ ok: true, host: 'x.example' })
  })
})
