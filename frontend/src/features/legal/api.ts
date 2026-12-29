const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export type LegalDocumentName = 'terms' | 'privacy'

export interface LegalVersion {
  version: string
  publishedOn: string
  draft: boolean
}

export interface LegalCurrent {
  terms: LegalVersion
  privacy: LegalVersion
  consent: { version: string; documents: string; healthData: string; declaration: string }
}

export interface LegalDocument extends LegalVersion {
  document: LegalDocumentName
  markdown: string
}

/** What creating an account sends (contracts/api.md): the versions read and the three boxes. */
export interface LegalAcceptance {
  termsVersion: string
  privacyVersion: string
  consentVersion: string
  acceptsDocuments: boolean
  consentsHealthData: boolean
  declaresAdultAndAuthority: boolean
}

/** Public routes: no session header. An answer that is not the expected shape is a failure, checked here and trusted inside. */
async function getPublic<T>(path: string, isExpected: (body: T) => boolean): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`)
  if (!res.ok) throw new Error('legal_unavailable')
  const body = (await res.json()) as T
  if (!isExpected(body)) throw new Error('legal_unavailable')
  return body
}

export const fetchCurrent = () =>
  getPublic<LegalCurrent>('/legal/current', (body) => !!body?.terms?.version && !!body.privacy?.version && !!body.consent?.documents)

export const fetchDocument = (name: LegalDocumentName) =>
  getPublic<LegalDocument>(`/legal/documents/${name}`, (body) => typeof body?.markdown === 'string')
