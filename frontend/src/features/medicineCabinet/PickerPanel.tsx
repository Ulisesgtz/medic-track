import type { Target } from './boxReader/types'
import { CABINET, expiresDate } from './cabinetText'
import type { PickerMessage } from './pickerMessage'
import type { Reading } from './boxReader/types'

// specs/113 (mock «pantalla-foto»): the question, what was read (correctable) and «Saltar» / «Usar». On the phone it keeps one height,
// so that the photo above never moves.

const { picker } = CABINET
const MAX_LENGTH: Record<Target, number> = { name: 120, strength: 60, expires: 60 }
const button = 'min-h-12 flex-1 cursor-pointer rounded-2xl px-5 text-base font-extrabold'
const outline = `${button} border-2 border-action text-action hover:bg-hint`
const solid = `${button} bg-confirmed text-white hover:bg-confirmed-hover disabled:cursor-not-allowed disabled:opacity-60`
const tiny = 'text-[14px] leading-[1.35]'

export interface Review {
  text: string
  onText: (text: string) => void
  /** What the field receives from the text as it is now; null when it can't be used. */
  usable: Reading | null
  /** What the field says now. */
  current: string
}

interface Props {
  web: boolean
  target: Target
  label: string
  message: PickerMessage
  progress: number
  review: Review | null
  known?: string
  onKnown: () => void
  onSkip: () => void
  onUse: (reading: Reading) => void
}

function Busy({ progress, label }: { progress: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} className="h-1.5 flex-none overflow-hidden rounded-full bg-hint-edge">
      <div className="h-full rounded-full bg-action motion-safe:animate-pulse" style={{ width: `${Math.max(45, Math.round(progress * 100))}%` }} />
    </div>
  )
}

/** The read text, to be corrected, and what will happen if it is used. */
function ReviewField({ target, label, review }: { target: Target; label: string; review: Review }) {
  const expires = target === 'expires' ? review.usable?.expires : undefined
  return (
    <>
      <input
        aria-label={`${picker.readLabel}: ${label}`}
        value={review.text}
        maxLength={MAX_LENGTH[target]}
        onChange={(e) => review.onText(e.target.value)}
        className="min-h-[52px] w-full min-w-0 flex-none rounded-[14px] border-2 border-action bg-hint px-3.5 text-base text-ink focus:border-ink focus:outline-none"
      />
      <div aria-live="polite" className="flex flex-col">
        {target === 'expires' && !expires && (
          <p className={tiny}>
            {picker.badDate} {picker.badDateHelp}
          </p>
        )}
        {expires && (
          <p className={tiny}>
            {picker.willBe} <b className="text-ink">{expiresDate(expires)}</b>
          </p>
        )}
        {review.current && (
          <p className={tiny}>
            {picker.currentLead} <b className="text-ink">«{review.current}»</b>
            {picker.currentRest}
          </p>
        )}
      </div>
    </>
  )
}

/** The question, the bar while the app works, and the help or the shortcut to a known name. */
function Question({ web, message, progress, known, onKnown }: Pick<Props, 'web' | 'message' | 'progress' | 'known' | 'onKnown'>) {
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      {message.ask && <p className={`${web ? 'text-[24px]' : 'text-[20px]'} leading-[1.2] font-black tracking-[-0.02em] text-ink`}>{message.ask}</p>}
      {message.busy && <Busy progress={progress} label={message.ask ?? ''} />}
      {known ? (
        <button type="button" onClick={onKnown} className="min-h-11 w-full cursor-pointer rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 text-left text-[15px] font-extrabold text-action">
          {picker.known(known)}
        </button>
      ) : (
        message.help && <p className="text-[15px] leading-[1.4]">{message.help}</p>
      )}
    </div>
  )
}

function Actions({ web, review, onSkip, onUse }: Pick<Props, 'web' | 'review' | 'onSkip' | 'onUse'>) {
  return (
    <div className={`flex flex-none gap-2.5 ${web ? '' : 'mt-auto'}`}>
      <button type="button" onClick={onSkip} className={outline}>
        {picker.skip}
      </button>
      {review && (
        <button type="button" disabled={!review.usable} onClick={() => review.usable && onUse(review.usable)} className={solid}>
          {picker.use}
        </button>
      )}
    </div>
  )
}

/** On the phone: with the date and what the field says, the two lines need the room the padding takes. */
function boxClass({ web, target, review }: Pick<Props, 'web' | 'target' | 'review'>) {
  if (web) return 'flex flex-col gap-3'
  const crowded = target === 'expires' && !!review?.current
  return `flex h-[212px] flex-none flex-col gap-2 overflow-y-auto rounded-t-[24px] bg-surface px-5 ${crowded ? 'py-2' : 'pt-[18px] pb-5'}`
}

export function PickerPanel(props: Props) {
  const { target, label, review } = props
  return (
    <div className={boxClass(props)}>
      <Question {...props} />
      {review && <ReviewField target={target} label={label} review={review} />}
      <Actions {...props} />
    </div>
  )
}
