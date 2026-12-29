import { useEffect, useState, type PropsWithChildren } from 'react'
import { createPortal } from 'react-dom'
import { DialogHostContext } from '../../shared/ui/dialogHost'
import { useBodyScrollLock } from '../../shared/ui/useBodyScrollLock'
import { trapTab } from '../../shared/ui/useDialogKeyboard'

/**
 * Everything in `<body>` but `cover` stops being usable, whatever is already there or arrives later (the app and its windows,
 * which are portals). On the way out it all comes back, with the focus on `focused`.
 */
function inertAround(cover: HTMLElement, focused: HTMLElement | null) {
  const made = new Set<Element>()
  const apply = () => {
    for (const element of document.body.children) {
      if (element === cover || element.hasAttribute('inert')) continue
      element.setAttribute('inert', '')
      made.add(element)
    }
  }
  apply()
  const observer = new MutationObserver(apply)
  observer.observe(document.body, { childList: true })
  return () => {
    observer.disconnect()
    made.forEach((element) => element.removeAttribute('inert'))
    focused?.focus()
  }
}

/**
 * Tab and Escape while covering. The windows underneath listen on `document`, so the two keys are stopped before they get there
 * and handled here: Tab stays in the window on top, and Escape presses its way out (`data-escape`) if it has one — the request
 * itself has none.
 */
function ownKeyboard(cover: HTMLElement) {
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Tab' && event.key !== 'Escape') return
    event.stopImmediatePropagation()
    const top = [...cover.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1) ?? cover
    if (event.key === 'Tab') trapTab(top, event)
    else top.querySelector<HTMLElement>('[data-escape]')?.click()
  }
  window.addEventListener('keydown', onKeyDown, true)
  return () => window.removeEventListener('keydown', onKeyDown, true)
}

/** An opaque screen over the whole app (specs/111, ui.md §4): nothing of what was recorded is seen or used behind it. */
export function AcceptanceCover({ children }: PropsWithChildren) {
  const [cover, setCover] = useState<HTMLDivElement | null>(null)
  // Read while first drawing: by the time of the effect the request has already taken the focus.
  const [focused] = useState(() => document.activeElement as HTMLElement | null)
  useBodyScrollLock()
  useEffect(() => {
    if (!cover) return
    const restore = inertAround(cover, focused)
    const release = ownKeyboard(cover)
    return () => {
      release()
      restore()
    }
  }, [cover, focused])

  return createPortal(
    <div ref={setCover} className="fixed inset-0 z-[60] overflow-y-auto bg-canvas">
      {cover && <DialogHostContext.Provider value={cover}>{children}</DialogHostContext.Provider>}
    </div>,
    document.body,
  )
}
