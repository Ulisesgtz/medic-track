import { useEffect, useState } from 'react'
import { readPreference, resolveTheme, type ResolvedTheme, type ThemePreference } from './themePreference'

// Spec 107 (contracts/ui-theme.md §4). public/theme-boot.js sets `data-theme` before the first frame; this keeps it right after:
// the device's own theme can change while the app is open (night falls, the person flips the system setting).
const DARK_QUERY = '(prefers-color-scheme: dark)'

function deviceMedia(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null
}

export function useTheme(): { preference: ThemePreference; resolved: ResolvedTheme } {
  const [preference] = useState(readPreference)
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

  return { preference, resolved }
}

/** Mounted once in main.tsx, outside the routes, so the theme follows the device in every screen (also /hijo, /toma and /medico). */
export function ThemeSync() {
  useTheme()
  return null
}
