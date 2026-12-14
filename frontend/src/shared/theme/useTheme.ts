import { useCallback, useEffect, useState } from 'react'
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
const DARK_QUERY = '(prefers-color-scheme: dark)'
// Same-tab announcement of a choice (`storage` only reaches the OTHER tabs): the card and ThemeSync are two users of this hook.
const CHOICE_EVENT = 'peditrack:theme-choice'

function deviceMedia(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null
}

export function useTheme(): {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
} {
  const [preference, setPreferenceState] = useState(readPreference)
  const [prefersDark, setPrefersDark] = useState(() => deviceMedia()?.matches ?? false)
  const resolved = resolveTheme(preference, prefersDark)

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  useEffect(() => {
    const media = deviceMedia()
    if (!media) return
    const onChange = (event: { matches: boolean }) => setPrefersDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    // Another tab chose (or cleared) the theme: read what it saved. Without storage nothing arrives, which is right.
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) setPreferenceState(readPreference())
    }
    const onChoice = (event: Event) => setPreferenceState((event as CustomEvent<ThemePreference>).detail)
    window.addEventListener('storage', onStorage)
    window.addEventListener(CHOICE_EVENT, onChoice)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(CHOICE_EVENT, onChoice)
    }
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    writePreference(next)
    window.dispatchEvent(new CustomEvent<ThemePreference>(CHOICE_EVENT, { detail: next }))
  }, [])

  return { preference, resolved, setPreference }
}

/** Mounted once in main.tsx, outside the routes, so the theme follows the device in every screen (also /hijo, /toma and /medico). */
export function ThemeSync() {
  useTheme()
  return null
}
