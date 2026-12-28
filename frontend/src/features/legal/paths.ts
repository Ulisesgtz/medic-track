import type { LegalDocumentName } from './api'

/** The same addresses as the public site's, so the links inside the documents work in both. */
export const LEGAL_PATHS: Record<LegalDocumentName, string> = { terms: '/terminos', privacy: '/aviso-de-privacidad' }

export const documentFromPath = (path: string): LegalDocumentName | undefined =>
  (Object.keys(LEGAL_PATHS) as LegalDocumentName[]).find((name) => LEGAL_PATHS[name] === path)
