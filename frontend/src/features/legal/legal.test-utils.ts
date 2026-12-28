import { screen } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import type { LegalCurrent, LegalDocument, LegalDocumentName } from './api'

export function legalCurrent(version = '2026-12-28'): LegalCurrent {
  const info = { version, publishedOn: version.slice(0, 10), draft: true }
  return {
    terms: info,
    privacy: info,
    consent: {
      version,
      documents: 'Leí y acepto los [Términos y condiciones](/terminos) y el [Aviso de privacidad](/aviso-de-privacidad).',
      healthData: 'Doy mi consentimiento para los datos de salud, como explica el Aviso de privacidad.',
      declaration: 'Declaro que soy mayor de edad.',
    },
  }
}

export function legalDocument(name: LegalDocumentName, markdown = '## 1. Sección\n\nTexto del documento.'): LegalDocument {
  return { document: name, version: '2026-12-28', publishedOn: '2026-12-28', draft: true, markdown }
}

/** The answer of the public legal routes, or `null` for any other address. */
export function legalAnswer(input: unknown, current: LegalCurrent = legalCurrent()): Response | null {
  const url = String(input)
  if (url.endsWith('/legal/current')) return { ok: true, json: async () => current } as Response
  const name = /\/legal\/documents\/(terms|privacy)$/.exec(url)?.[1] as LegalDocumentName | undefined
  return name ? ({ ok: true, json: async () => legalDocument(name) } as Response) : null
}

/** What `POST /accounts` carries after checking the three boxes against `legalCurrent(version)`. */
export function sentAcceptance(version = '2026-12-28') {
  return {
    termsVersion: version,
    privacyVersion: version,
    consentVersion: version,
    acceptsDocuments: true,
    consentsHealthData: true,
    declaresAdultAndAuthority: true,
  }
}

/** Ticks the three boxes, waiting for them to load. */
export async function checkAllBoxes(user: ReturnType<typeof userEvent.setup>) {
  const boxes = await screen.findAllByRole('checkbox')
  for (const box of boxes) await user.click(box)
}
