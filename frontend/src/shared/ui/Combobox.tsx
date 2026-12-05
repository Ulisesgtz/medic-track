import { useId, useRef, useState, type KeyboardEvent, type Ref } from 'react'

export interface ComboboxOption {
  id: string
  label: string
  /** A second line under the label (the doctor's specialty). */
  detail?: string
}

interface ComboboxProps {
  id: string
  value: string
  onChange: (text: string) => void
  onSelect: (option: ComboboxOption) => void
  /** What matches the text: the caller filters, the combobox only shows. */
  options: ComboboxOption[]
  /** The accessible name of the list («Sugerencias del directorio»). */
  listLabel: string
  /** The input's classes (each form brings its own field). */
  inputClassName: string
  placeholder?: string
  disabled?: boolean
  maxLength?: number
  invalid?: boolean
  describedBy?: string
  /** The input element, for a form library that focuses the field with an error. */
  inputRef?: Ref<HTMLInputElement>
}

type KeyAction = 'next' | 'previous' | 'select' | 'close'

/** What a key does: the arrows always move (and open the list); Enter and Escape only act while the list is open, closed they keep their usual job. */
function keyAction(key: string, expanded: boolean): KeyAction | null {
  if (key === 'ArrowDown') return 'next'
  if (key === 'ArrowUp') return 'previous'
  if (!expanded) return null
  if (key === 'Enter') return 'select'
  return key === 'Escape' ? 'close' : null
}

/** The option the arrows land on, wrapping around the ends. */
const stepIndex = (current: number, step: number, length: number) => (current + step + length) % length

function OptionRow({ option, id, active, onChoose, onHover, first }: { option: ComboboxOption; id: string; active: boolean; onChoose: () => void; onHover: () => void; first: boolean }) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onClick={onChoose}
      onMouseMove={onHover}
      className={`flex min-h-14 cursor-pointer flex-col justify-center gap-px px-4 py-2 ${active ? 'bg-hint' : ''} ${first ? '' : 'border-t border-hint-edge'}`}
    >
      <span className="text-base font-extrabold text-ink [overflow-wrap:anywhere]">{option.label}</span>
      {option.detail && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{option.detail}</span>}
    </div>
  )
}

/**
 * A text field with suggestions (ARIA 1.2 «combobox» with a «listbox»; specs/099, mock D): the suggestions are only a help, **what is
 * typed is always accepted as it is**. The list opens when typing or with the arrow down and the first option is highlighted; the
 * arrows move, Enter takes the highlighted one (only while the list is open: closed, Enter does what it did), Escape closes it and
 * leaving the field closes it. Used by the field «Doctor» of a consultation and of an appointment.
 */
export function Combobox({ id, value, onChange, onSelect, options, listLabel, inputClassName, placeholder, disabled, maxLength, invalid, describedBy, inputRef }: ComboboxProps) {
  const listId = `${useId()}-list`
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const expanded = open && options.length > 0
  const current = Math.min(active, Math.max(options.length - 1, 0))
  const optionId = (index: number) => `${listId}-${index}`

  const choose = (option: ComboboxOption) => {
    setOpen(false)
    onSelect(option)
  }
  const move = (step: number) => {
    setOpen(true)
    setActive(expanded ? stepIndex(current, step, options.length) : 0)
  }
  const actions: Record<KeyAction, () => void> = {
    next: () => move(1),
    previous: () => move(-1),
    select: () => choose(options[current]),
    close: () => setOpen(false),
  }

  // The Enter that commits an IME composition is not a choice. Safari sends it AFTER `compositionend` (with `keyCode` 229), so the
  // composition is only considered over one tick later.
  const composing = useRef(false)
  const endComposition = () => {
    setTimeout(() => {
      composing.current = false
    }, 0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    const action = keyAction(event.key, expanded)
    if (!action) return
    event.preventDefault()
    if (action === 'close') event.stopPropagation()
    actions[action]()
  }

  return (
    <>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded ? optionId(current) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        className={inputClassName}
        onChange={(e) => {
          setOpen(true)
          setActive(0)
          onChange(e.target.value)
        }}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={endComposition}
        onBlur={() => setOpen(false)}
      />
      {/* Kept in the page even when closed, so `aria-controls` always points at something. */}
      <div
        role="listbox"
        id={listId}
        aria-label={listLabel}
        hidden={!expanded}
        // Pressing an option must not take the focus off the field (which would close the list before the click lands).
        onMouseDown={(e) => e.preventDefault()}
        className="-mt-0.5 overflow-hidden rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]"
      >
        {options.map((option, index) => (
          <OptionRow key={option.id} option={option} id={optionId(index)} active={index === current} first={index === 0} onChoose={() => choose(option)} onHover={() => setActive(index)} />
        ))}
      </div>
    </>
  )
}
