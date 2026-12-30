import { WORDMARK } from './logoShape'

/**
 * The name «PediTrack» as a path (specs/112, research R4), in the color of the text around it and sized by the letter the caller names
 * (`text-2xl`…): 0.878 of it tall, as the word measured (see logoShape.ts). Not announced: the logo next to it says the name.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox={WORDMARK.viewBox} aria-hidden="true" className={`h-[0.878em] w-[4.603em] shrink-0 fill-current ${className}`}>
      <path d={WORDMARK.d} />
    </svg>
  )
}
