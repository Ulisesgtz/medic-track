import { documentFromPath } from './paths'
import type { LegalAcceptance, LegalCurrent, LegalDocumentName } from './api'

// specs/111: the rules of the three boxes, without React.

export const CONSENT_KEYS = ['documents', 'healthData', 'declaration'] as const
export type ConsentKey = (typeof CONSENT_KEYS)[number]
export type Checks = Record<ConsentKey, boolean>

/** Nothing is ever ticked beforehand. */
export const NONE_CHECKED: Checks = { documents: false, healthData: false, declaration: false }

export const firstMissing = (checks: Checks): ConsentKey | undefined => CONSENT_KEYS.find((key) => !checks[key])

/** What was read and ticked: the versions on screen, or `null` while a box is missing. */
export function buildAcceptance(current: LegalCurrent, checks: Checks): LegalAcceptance | null {
  if (firstMissing(checks)) return null
  return {
    termsVersion: current.terms.version,
    privacyVersion: current.privacy.version,
    consentVersion: current.consent.version,
    acceptsDocuments: checks.documents,
    consentsHealthData: checks.healthData,
    declaresAdultAndAuthority: checks.declaration,
  }
}

export const versionKey = (current: LegalCurrent) => `${current.terms.version}|${current.privacy.version}|${current.consent.version}`

export const isOutdated = (error: unknown) => (error as { kind?: unknown } | null)?.kind === 'legal_version_outdated'

export type SentencePart = string | { text: string; document: LegalDocumentName }

/** The server writes its links as Markdown, `[text](/path)`; only the two documents become links, without the Markdown reader. */
export function splitLinks(sentence: string): SentencePart[] {
  const parts: SentencePart[] = []
  let from = 0
  for (const match of sentence.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    const document = documentFromPath(match[2])
    if (!document) continue
    if (match.index > from) parts.push(sentence.slice(from, match.index))
    parts.push({ text: match[1], document })
    from = match.index + match[0].length
  }
  if (from < sentence.length) parts.push(sentence.slice(from))
  return parts
}
