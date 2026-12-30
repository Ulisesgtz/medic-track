import type { ReactNode } from 'react'
import type { Target } from './boxReader/types'
import { CABINET } from './cabinetText'
import { TARGET_LABEL } from './targets'

// specs/113 (mock «pantalla-foto», the form): a field's label, its mark and, with a photo just chosen, «Leer de la foto».

export function FieldTag({ text }: { text: string }) {
  return <span className="rounded-full border border-hint-border bg-hint px-[9px] py-0.5 text-[13px] font-extrabold whitespace-nowrap text-action">{text}</span>
}

/** The button of one field; its accessible name says which. */
export function ReadFromPhoto({ target, onRead }: { target: Target; onRead: (from: HTMLElement) => void }) {
  return (
    <button
      type="button"
      aria-label={`${CABINET.readFromPhoto}: ${TARGET_LABEL[target]}`}
      onClick={(e) => onRead(e.currentTarget)}
      className="ml-auto min-h-11 cursor-pointer text-[15px] font-extrabold whitespace-nowrap text-action hover:underline"
    >
      {CABINET.readFromPhoto}
    </button>
  )
}

export function FieldHead({ id, mark, action, children }: { id: string; mark: ReactNode; action: ReactNode; children: ReactNode }) {
  return (
    // The mark drops under the label when they don't fit; «Leer de la foto» stays at the right.
    <div className="flex flex-wrap items-center gap-x-2">
      <div className="flex min-w-min flex-1 flex-wrap items-center gap-x-2 gap-y-0">
        <label htmlFor={id} className="text-[14px] font-bold text-ink">
          {children}
        </label>
        {mark}
      </div>
      {action}
    </div>
  )
}
