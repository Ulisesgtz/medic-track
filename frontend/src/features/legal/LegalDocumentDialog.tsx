import { useId, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { formatDateWritten } from '../../shared/date'
import { useDialogHost } from '../../shared/ui/dialogHost'
import { useBodyScrollLock } from '../../shared/ui/useBodyScrollLock'
import { useDialogKeyboard } from '../../shared/ui/useDialogKeyboard'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { LegalDocumentBody } from './LegalDocumentBody'
import { LEGAL } from './legalText'
import { useDocumentState } from './useDocumentState'
import type { LegalDocumentName } from './api'

interface Props {
  initial: LegalDocumentName
  /** The link that opened it: the focus goes back there. */
  opener: RefObject<HTMLElement | null>
  onClose: () => void
  /** Opened from the acceptance boxes: the versions that would be accepted, the only ones it shows. */
  expected?: Record<LegalDocumentName, string>
}

const texts = LEGAL.documents

/** A document over a form (specs/111, ui.md §3), so what was typed stays: the whole screen on the phone, 760 px on the web. */
export function LegalDocumentDialog({ initial, opener, onClose, expected }: Props) {
  const id = useId()
  const desktop = useIsDesktop()
  const [name, setName] = useState(initial)
  const state = useDocumentState(name, expected?.[name])
  const dialog = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useBodyScrollLock()
  const host = useDialogHost()
  useDialogKeyboard(dialog, close, opener, false, onClose)

  return createPortal(
    <div className={`fixed inset-0 z-50 flex bg-band/70 ${desktop ? 'items-center justify-center p-6' : ''}`}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={`flex w-full flex-col bg-surface ${desktop ? 'max-h-[90vh] max-w-[760px] rounded-3xl' : 'h-full'}`}
      >
        {/* A new key per document: the text of the next one starts at the top. */}
        <div key={name} className={`flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto ${desktop ? 'p-8' : 'px-5 pt-6 pb-4'}`}>
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-title`} className="text-[26px] leading-[1.15] font-black tracking-[-0.02em] text-ink">
              {texts[name]}
            </h2>
            {state.data && <p className="text-[15px] text-body">{texts.version(formatDateWritten(state.data.publishedOn))}</p>}
          </div>
          <LegalDocumentBody state={state} onOpenDocument={setName} headingOffset={1} />
        </div>
        <div className={`border-t border-hint-edge ${desktop ? 'px-8 py-4' : 'px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'}`}>
          <button
            ref={close}
            type="button"
            data-escape
            onClick={onClose}
            className={`min-h-12 cursor-pointer rounded-2xl border-2 border-action px-6 text-base font-extrabold text-action hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action ${desktop ? '' : 'w-full'}`}
          >
            {texts.close}
          </button>
        </div>
      </div>
    </div>,
    host,
  )
}
