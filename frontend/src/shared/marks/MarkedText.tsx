/**
 * The text of a marked dose chip: «✓ 12:07» or «✓ por Rosa, 08:05». The tick is decoration (`aria-hidden`); the words and the
 * time are what the button's accessible name must contain (WCAG 2.5.3, see `markedName`). Records who/when, never interprets.
 */
export function MarkedText({ text }: { text: string }) {
  return (
    <>
      <span aria-hidden="true">✓</span> {text}
    </>
  )
}
