import { useCallback, useEffect, useSyncExternalStore } from 'react'
import {
  THEME_STORAGE_KEY,
  readPreference,
  resolveTheme,
  writePreference,
  type ResolvedTheme,
  type ThemePreference,
} from './themePreference'

// Spec 107 (contracts/ui-theme.md §4). public/theme-boot.js sets `data-theme` before the first frame; this keeps it right after:
// the device's own theme can change while the app is open, and the person can choose a theme in «Mi cuenta».
//
// The choice lives in ONE module-level store shared by every consumer of the tab (the card and ThemeSync, mounted once in main.tsx
// and so alive for as long as the app is). With the storage blocked a write is lost, but the store still remembers it: the card can
// unmount and mount again (leaving «Mi cuenta» and coming back) without falling back to «system». Other tabs reach it through the
// `storage` event; the device's theme through its media query. Only `applyTheme` writes `data-theme`.
const DARK_QUERY = '(prefers-color-scheme: dark)'

function deviceMedia(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null
}

const deviceIsDark = () => deviceMedia()?.matches ?? false

// null while nobody listens: then the storage is read each time (and a lost write has nobody to be remembered for).
let current: ThemePreference | null = null
const listeners = new Set<() => void>()
const getPreference = () => current ?? readPreference()

function notify() {
  listeners.forEach((listener) => listener())
}

function onStorage(event: StorageEvent) {
  // Another tab chose (or cleared) the theme: read what it saved. Without storage nothing arrives, which is right.
  if (event.key !== THEME_STORAGE_KEY && event.key !== null) return
  current = readPreference()
  notify()
}

let media: MediaQueryList | null = null

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    current = readPreference()
    window.addEventListener('storage', onStorage)
    media = deviceMedia()
    media?.addEventListener('change', notify)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage)
      media?.removeEventListener('change', notify)
      media = null
      current = null
    }
  }
}

function choose(next: ThemePreference) {
  writePreference(next)
  if (listeners.size > 0) current = next
  notify()
}

/** The single writer of `<html data-theme>`. */
function applyTheme(resolved: ResolvedTheme) {
  document.documentElement.dataset.theme = resolved
}

export function useTheme(): {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
} {
  const preference = useSyncExternalStore(subscribe, getPreference)
  const prefersDark = useSyncExternalStore(subscribe, deviceIsDark)
  const resolved = resolveTheme(preference, prefersDark)

  useEffect(() => {
    applyTheme(resolved)
  }, [resolved])

  const setPreference = useCallback((next: ThemePreference) => choose(next), [])

  return { preference, resolved, setPreference }
}

/** Mounted once in main.tsx, outside the routes, so the theme follows the device in every screen (also /hijo, /toma and /medico). */
export function ThemeSync() {
  useTheme()
  return null
}
