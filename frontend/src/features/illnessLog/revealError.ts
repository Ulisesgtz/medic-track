/**
 * Takes the first error of the form to the parent's eyes: the page scrolls it to the middle of the screen (on the phone it would be
 * left under the fixed «Guardar» bar) and focuses it so a screen reader reads it. The error lines are `role="alert"` with
 * `tabIndex={-1}`; the first in the page is the first in the form.
 */
export function revealFirstError(root: ParentNode = document): void {
  const first = root.querySelector<HTMLElement>('[role="alert"][tabindex="-1"]')
  if (!first) return
  first.scrollIntoView?.({ block: 'center' })
  first.focus({ preventScroll: true })
}
