import { useCallback, useRef, useState } from 'react'
import { LazyLegalDocumentDialog } from './LazyLegalDocumentDialog'
import type { LegalDocumentName } from './api'

/** A document opened over what is on screen: `show` it from a link and draw `dialog`. */
export function useLegalDialog() {
  const [open, setOpen] = useState<LegalDocumentName | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const show = useCallback((document: LegalDocumentName, from: HTMLElement) => {
    opener.current = from
    setOpen(document)
  }, [])
  const close = useCallback(() => setOpen(null), [])
  const dialog = open && <LazyLegalDocumentDialog initial={open} opener={opener} onClose={close} />
  return { show, dialog }
}
