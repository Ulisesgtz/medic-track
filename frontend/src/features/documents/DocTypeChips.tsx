import type { KeyboardEvent } from 'react'
import { selectedFill } from '../../shared/ui/selection'
import { DocTypeIcon } from './DocTypeIcon'
import { TYPE_NAMES, TYPE_ORDER } from './documentText'
import type { DocumentType } from './types'

interface DocTypeChipsProps {
  value: DocumentType | ''
  onChange: (type: DocumentType) => void
  /** The id of the error line that describes the group when it is invalid. */
  describedBy?: string
  invalid?: boolean
}

const chip =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[1.5px] py-0 pr-3.5 pl-2.5 text-[15px] leading-[normal] font-extrabold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

/**
 * The six types as a radio group (specs/103, contracts/ui.md): only the chosen one (or the first, with none) is in the tab order and
 * the arrows move the choice. The chosen one is in the action blue (spec 078), never in ink.
 */
export function DocTypeChips({ value, onChange, describedBy, invalid }: DocTypeChipsProps) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (step === 0) return
    e.preventDefault()
    const at = (index + step + TYPE_ORDER.length) % TYPE_ORDER.length
    onChange(TYPE_ORDER[at])
    e.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [at]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label="Tipo de documento"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className="flex flex-wrap gap-2"
    >
      {TYPE_ORDER.map((type, i) => {
        const checked = value === type
        const tabbable = checked || (value === '' && i === 0)
        return (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={tabbable ? 0 : -1}
            onClick={() => onChange(type)}
            onKeyDown={(e) => onKey(e, i)}
            className={`${chip} ${checked ? selectedFill : `${invalid ? 'border-error' : 'border-hint-border'} bg-surface text-ink hover:bg-hint`}`}
          >
            <DocTypeIcon type={type} className="size-[18px]" />
            {TYPE_NAMES[type]}
          </button>
        )
      })}
    </div>
  )
}
