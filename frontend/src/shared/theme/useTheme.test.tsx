import { act, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_STORAGE_KEY } from './themePreference'
import { ThemeSync, useTheme } from './useTheme'

type Listener = (event: { matches: boolean }) => void

/** A controllable `matchMedia('(prefers-color-scheme: dark)')`. */
function stubSystem(initiallyDark: boolean) {
  const listeners = new Set<Listener>()
  const queries: string[] = []
  const mql = {
    matches: initiallyDark,
    addEventListener: (_: string, cb: Listener) => listeners.add(cb),
    removeEventListener: (_: string, cb: Listener) => listeners.delete(cb),
  }
  vi.stubGlobal('matchMedia', (query: string) => {
    queries.push(query)
    return mql
  })
  return {
    listeners,
    queries,
    change(dark: boolean) {
      mql.matches = dark
      listeners.forEach((cb) => cb({ matches: dark }))
    },
  }
}

const theme = () => document.documentElement.dataset.theme

beforeEach(() => {
  delete document.documentElement.dataset.theme
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('useTheme', () => {
  it('follows the device while the preference is system, without remounting', () => {
    const system = stubSystem(false)
    const { result } = renderHook(() => useTheme())
    expect(system.queries).toContain('(prefers-color-scheme: dark)')
    expect(result.current).toMatchObject({ preference: 'system', resolved: 'light' })
    expect(theme()).toBe('light')

    act(() => system.change(true))
    expect(result.current.resolved).toBe('dark')
    expect(theme()).toBe('dark')

    act(() => system.change(false))
    expect(result.current.resolved).toBe('light')
    expect(theme()).toBe('light')
  })

  it('starts dark when the device is dark', () => {
    stubSystem(true)
    const { result } = renderHook(() => useTheme())
    expect(result.current.resolved).toBe('dark')
    expect(theme()).toBe('dark')
  })

  it.each([
    ['light', true, 'light'],
    ['dark', false, 'dark'],
  ] as const)('with %s chosen, ignores the device (dark=%s)', (chosen, deviceDark, expected) => {
    localStorage.setItem(THEME_STORAGE_KEY, chosen)
    const system = stubSystem(deviceDark)
    const { result } = renderHook(() => useTheme())
    expect(result.current).toMatchObject({ preference: chosen, resolved: expected })
    act(() => system.change(!deviceDark))
    expect(result.current.resolved).toBe(expected)
    expect(theme()).toBe(expected)
  })

  it('removes its listener when it unmounts', () => {
    const system = stubSystem(false)
    const { unmount } = renderHook(() => useTheme())
    expect(system.listeners.size).toBe(1)
    unmount()
    expect(system.listeners.size).toBe(0)
  })

  it('is light when the browser has no matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    const { result } = renderHook(() => useTheme())
    expect(result.current.resolved).toBe('light')
    expect(theme()).toBe('light')
  })
})

describe('useTheme: choosing here and in another tab', () => {
  it('setPreference(dark) saves the key and sets data-theme at once, even with the device in light', () => {
    stubSystem(false)
    const { result } = renderHook(() => useTheme())
    act(() => result.current.setPreference('dark'))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(result.current).toMatchObject({ preference: 'dark', resolved: 'dark' })
    expect(theme()).toBe('dark')
  })

  it('setPreference(system) removes the key and goes back to the device', () => {
    const system = stubSystem(false)
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const { result } = renderHook(() => useTheme())
    expect(theme()).toBe('dark')
    act(() => result.current.setPreference('system'))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
    expect(result.current).toMatchObject({ preference: 'system', resolved: 'light' })
    act(() => system.change(true))
    expect(theme()).toBe('dark')
  })

  it('a choice made through one hook reaches the others of the same tab (the card and ThemeSync)', () => {
    const system = stubSystem(false)
    const card = renderHook(() => useTheme())
    const sync = renderHook(() => useTheme())
    act(() => card.result.current.setPreference('dark'))
    expect(sync.result.current.preference).toBe('dark')
    // The device changes: ThemeSync must not bring the old «system» back over the choice.
    act(() => system.change(false))
    expect(theme()).toBe('dark')
  })

  it('a storage event of another tab with the key updates preference and resolved', () => {
    stubSystem(false)
    const { result } = renderHook(() => useTheme())
    act(() => {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }))
    })
    expect(result.current).toMatchObject({ preference: 'dark', resolved: 'dark' })
    expect(theme()).toBe('dark')
    act(() => {
      localStorage.removeItem(THEME_STORAGE_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: null }))
    })
    expect(result.current).toMatchObject({ preference: 'system', resolved: 'light' })
  })

  it('ignores storage events of other keys', () => {
    stubSystem(false)
    const { result } = renderHook(() => useTheme())
    act(() => {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: 'otra-cosa', newValue: 'x' }))
    })
    expect(result.current.preference).toBe('system')
  })

  it('stops listening to storage when the last one unmounts', () => {
    stubSystem(false)
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useTheme())
    unmount()
    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function))
    remove.mockRestore()
  })
})

describe('useTheme: storage blocked', () => {
  it('the choice survives the card leaving and coming back (ThemeSync stays mounted)', () => {
    stubSystem(false)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const sync = renderHook(() => useTheme())
    const card = renderHook(() => useTheme())
    act(() => card.result.current.setPreference('dark'))
    expect(theme()).toBe('dark')
    card.unmount()
    const again = renderHook(() => useTheme())
    expect(again.result.current).toMatchObject({ preference: 'dark', resolved: 'dark' })
    expect(theme()).toBe('dark')
    expect(sync.result.current.preference).toBe('dark')
    vi.restoreAllMocks()
  })

  it('forgets the lost choice once nobody listens any more', () => {
    stubSystem(false)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const first = renderHook(() => useTheme())
    act(() => first.result.current.setPreference('dark'))
    first.unmount()
    vi.restoreAllMocks()
    expect(renderHook(() => useTheme()).result.current.preference).toBe('system')
  })
})

describe('ThemeSync', () => {
  it('draws nothing and keeps data-theme in step with the device', () => {
    const system = stubSystem(true)
    const { container } = render(<ThemeSync />)
    expect(container).toBeEmptyDOMElement()
    expect(theme()).toBe('dark')
    act(() => system.change(false))
    expect(theme()).toBe('light')
  })
})
