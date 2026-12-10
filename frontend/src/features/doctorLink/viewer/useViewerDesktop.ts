import { useState } from 'react'
import { useIsDesktop } from '../../../shared/ui/useIsDesktop'

/**
 * `useIsDesktop` for the doctor's reading, which is also printed. While the browser lays out the paper the viewport is the
 * sheet (narrower than 900 px) and the media query flips: the page must not turn into the phone's design in the middle of
 * the print, so the last answer given on screen is kept for as long as the media is `print`.
 */
export function useViewerDesktop(): boolean {
  const live = useIsDesktop()
  const [onScreen, setOnScreen] = useState(live)
  const printing = typeof window.matchMedia === 'function' && window.matchMedia('print').matches
  if (!printing && onScreen !== live) setOnScreen(live)
  return printing ? onScreen : live
}
