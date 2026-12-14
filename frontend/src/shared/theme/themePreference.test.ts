import { afterEach, describe, expect, it, vi } from 'vitest'
import { THEME_STORAGE_KEY, readPreference, resolveTheme, writePreference } from './themePreference'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('themePreference', () => {
  it('uses the key peditrack.theme', () => {
    expect(THEME_STORAGE_KEY).toBe('peditrack.theme')
  })

  it.each(['light', 'dark'] as const)('reads %s', (value) => {
    localStorage.setItem(THEME_STORAGE_KEY, value)
    expect(readPreference()).toBe(value)
  })

  it.each([null, '', 'system', 'DARK', 'blue', ' dark'])('reads system when the value is %j', (value) => {
    if (value !== null) localStorage.setItem(THEME_STORAGE_KEY, value)
    expect(readPreference()).toBe('system')
  })

  it('writes light and dark under the key', () => {
    writePreference('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    writePreference('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('writes system by removing the key', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    writePreference('system')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it('reads system and does not throw when the storage throws (private mode)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readPreference()).toBe('system')
    expect(() => writePreference('dark')).not.toThrow()
    expect(() => writePreference('system')).not.toThrow()
  })

  it('resolves a chosen theme to itself and system to what the device prefers', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })
})
