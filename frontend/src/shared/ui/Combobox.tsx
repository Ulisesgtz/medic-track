import { useId, useState, type KeyboardEvent } from 'react'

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
  /** The accessible name of the list («Doctores de tu directorio»). */
  listLabel: string
  /** The input's classes (each form brings its own field). */
  inputClassName: string
  placeholder?: string
  disabled?: boolean
  maxLength?: number
  invalid?: boolean
  describedBy?: string
}

/**
 * A text field with suggestions (ARIA 1.2 «combobox» with a «listbox»; specs/099, mock D): the suggestions are only a help, **what is
 * typed is always accepted as it is**. The list opens when typing or with the arrow down and the first option is highlighted; the
 * arrows move, Enter takes the highlighted one (only while the list is open: closed, Enter does what it did), Escape closes it and
 * leaving the field closes it. Used by the field «Doctor» of a consultation and of an appointment.
 */
export function Combobox({ id, value, onChange, onSelect, options, listLabel, inputClassName, placeholder, disabled, maxLength, invalid, describedBy }: ComboboxProps) {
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
    setActive(expanded ? (current + step + options.length) % options.length : 0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(event.key === 'ArrowDown' ? 1 : -1)
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault()
      choose(options[current])
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded ? optionId(current) : undefined}
        aria-invalid={invalid ? true : undefined}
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
          <div
            key={option.id}
            id={optionId(index)}
            role="option"
            aria-selected={index === current}
            onClick={() => choose(option)}
            onMouseMove={() => setActive(index)}
            className={`flex min-h-14 cursor-pointer flex-col justify-center gap-px px-4 py-2 ${index === current ? 'bg-hint' : ''} ${index > 0 ? 'border-t border-hint-edge' : ''}`}
          >
            <span className="text-base font-extrabold text-ink [overflow-wrap:anywhere]">{option.label}</span>
            {option.detail && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{option.detail}</span>}
          </div>
        ))}
      </div>
    </>
  )
}
