import { Link } from 'react-router-dom'
import { LEGAL } from './legalText'
import { LEGAL_PATHS } from './paths'
import { useLegalDialog } from './useLegalDialog'
import type { LegalDocumentName } from './api'

/** Little padding on purpose: more would cover the link on the next line where the sentence wraps. */
const LINK = 'py-0.5 font-bold text-action underline'

interface DocumentLinkProps {
  document: LegalDocumentName
  children: string
  /** With it, the document opens over the screen; without it, the link goes to its page. */
  onOpen?: (document: LegalDocumentName, from: HTMLElement) => void
}

/** A link to one of the two documents, inside a sentence. */
export function DocumentLink({ document, children, onOpen }: DocumentLinkProps) {
  if (!onOpen) return <Link to={LEGAL_PATHS[document]} className={LINK}>{children}</Link>
  return (
    <a
      href={LEGAL_PATHS[document]}
      className={LINK}
      onClick={(e) => {
        e.preventDefault()
        onOpen(document, e.currentTarget)
      }}
    >
      {children}
    </a>
  )
}

/**
 * «Antes de crear tu cuenta con Google…» (specs/111, ui.md §2), with the two links. In a signup form the documents open over it, so
 * nothing typed is lost; in «Iniciar sesión» (`asPage`) they open as pages.
 */
export function LegalLinks({ asPage = false }: { asPage?: boolean }) {
  const { show, dialog } = useLegalDialog()
  const onOpen = asPage ? undefined : show
  const texts = LEGAL.google
  return (
    <>
      <p className="text-center text-[13px] leading-relaxed text-muted">
        {texts.before}
        <DocumentLink document="terms" onOpen={onOpen}>{texts.terms}</DocumentLink>
        {texts.between}
        <DocumentLink document="privacy" onOpen={onOpen}>{texts.privacy}</DocumentLink>
        {texts.after}
      </p>
      {dialog}
    </>
  )
}
