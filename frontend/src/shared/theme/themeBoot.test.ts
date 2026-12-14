import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { THEME_STORAGE_KEY } from './themePreference'

// public/theme-boot.js runs in the <head> before the first frame (spec 107, contracts §3): the same rule as themePreference.ts,
// with no imports, so it is executed here the way the browser does.
const source = readFileSync(`${process.cwd()}/public/theme-boot.js`, 'utf8')
const html = readFileSync(`${process.cwd()}/index.html`, 'utf8')

function boot(deviceDark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: deviceDark }))
  delete document.documentElement.dataset.theme
  new Function(source)()
  return document.documentElement.dataset.theme
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('public/theme-boot.js', () => {
  it('follows the device when nothing was chosen', () => {
    expect(boot(true)).toBe('dark')
    expect(boot(false)).toBe('light')
  })

  it.each(['light', 'dark'] as const)('a chosen %s wins over the device', (chosen) => {
    localStorage.setItem(THEME_STORAGE_KEY, chosen)
    expect(boot(chosen === 'light')).toBe(chosen)
  })

  it('treats any other stored value as system', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'azul')
    expect(boot(true)).toBe('dark')
  })

  it('a blocked storage counts as «system»: the device still decides', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(boot(true)).toBe('dark')
    expect(boot(false)).toBe('light')
  })

  it('is light when matchMedia itself fails', () => {
    vi.stubGlobal('matchMedia', undefined)
    delete document.documentElement.dataset.theme
    new Function(source)()
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('uses the same key as the app', () => {
    expect(source).toContain(`'${THEME_STORAGE_KEY}'`)
  })

  it('is an external synchronous script in the head, before boot-guard.js', () => {
    const boots = html.indexOf('<script src="/theme-boot.js"></script>')
    expect(boots).toBeGreaterThan(-1)
    expect(boots).toBeLessThan(html.indexOf('<script src="/boot-guard.js"></script>'))
    expect(boots).toBeLessThan(html.indexOf('</head>'))
  })
})
