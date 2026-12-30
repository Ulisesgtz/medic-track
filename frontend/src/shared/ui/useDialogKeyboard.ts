import { useEffect, useRef, type RefObject } from 'react'

/** The next element to focus when Tab leaves the dialog's first or last control, or null when Tab goes on its way. */
function tabTarget(focusable: HTMLElement[], active: Element | null, backwards: boolean): HTMLElement | null {
  if (focusable.length === 0) return null
  if (backwards && active === focusable[0]) return focusable[focusable.length - 1]
  if (!backwards && active === focusable[focusable.length - 1]) return focusable[0]
  return null
}

/** Keeps a Tab press inside `dialog`. */
export function trapTab(dialog: HTMLElement | null, event: KeyboardEvent) {
  // What Tab skips (a group with a single tab stop, specs/113) is not an edge of the dialog.
  const focusable = Array.from(dialog?.querySelectorAll<HTMLElement>('input, textarea, select, a[href], button:not([disabled])') ?? []).filter((el) => el.tabIndex >= 0)
  const active = document.activeElement
  // Focus that fell outside the dialog (the focused button went away, or the page was clicked): Tab comes back to its first
  // control, Shift+Tab to its last, instead of walking the page behind.
  const outside = !dialog?.contains(active) && focusable.length > 0
  const target = outside ? focusable[event.shiftKey ? focusable.length - 1 : 0] : tabTarget(focusable, active, event.shiftKey)
  if (!target) return
  event.preventDefault()
  target.focus()
}

/**
 * A real dialog's keyboard: focus starts on `first`, Escape closes (never while it works), Tab stays inside and focus goes back to the
 * button that opened it.
 */
export function useDialogKeyboard(dialog: RefObject<HTMLElement | null>, first: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, busy: boolean, onClose: () => void) {
  const busyRef = useRef(busy)
  useEffect(() => {
    busyRef.current = busy
  })
  useEffect(() => {
    const restoreTo = opener.current
    first.current?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busyRef.current) onClose()
        return
      }
      if (event.key === 'Tab') trapTab(dialog.current, event)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      restoreTo?.focus()
    }
  }, [onClose, opener, dialog, first])
}
