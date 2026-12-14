// Spec 107: the theme chosen on THIS device. Kept in `localStorage` like reminders/deviceChoice.ts (always in try/catch: private
// mode or blocked storage just means no memory, and the app follows the device). `system` is stored by removing the key.
// public/theme-boot.js applies the same rule before React mounts: keep the two together.

export const THEME_STORAGE_KEY = 'peditrack.theme'

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

/** What the person chose here; anything but «light» or «dark» (missing, empty, corrupt, no storage) is «system». */
export function readPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

export function writePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // No storage: the choice lasts only while this tab is open.
  }
}

/** The theme on screen: the chosen one, or what the device prefers when the choice is «system». */
export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return prefersDark ? 'dark' : 'light'
  return preference
}
