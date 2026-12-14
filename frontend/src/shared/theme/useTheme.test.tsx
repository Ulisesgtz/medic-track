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
    expect(result.current).toEqual({ preference: 'system', resolved: 'light' })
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
    expect(result.current).toEqual({ preference: chosen, resolved: expected })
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
