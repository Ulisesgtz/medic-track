import { ApiError } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import type { AccountLegal } from '../home/types'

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

export class LegalApiError extends ApiError<'legal_version_outdated' | 'unknown'> {}

/** The two calls of an account that exists (contracts/api.md), with the session. */
async function sendForAccount(method: string, path: string, token: string | null, body?: unknown): Promise<Response> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...withAuthHeader(token) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.ok) return res
  const answer = (await res.json().catch(() => ({}))) as { error?: string }
  const kind = answer.error === 'legal_version_outdated' ? answer.error : 'unknown'
  throw new LegalApiError(kind, `legal request failed: ${res.status}`)
}

/** POST /accounts/{id}/legal-acceptance: answers where the account now stands. */
export async function acceptLegal(accountId: string, token: string | null, acceptance: LegalAcceptance): Promise<AccountLegal> {
  const res = await sendForAccount('POST', `/accounts/${accountId}/legal-acceptance`, token, acceptance)
  return (await res.json()) as AccountLegal
}

/** PUT /accounts/{id}/legal-notice: the notice of the minor changes was seen (204). */
export async function closeLegalNotice(accountId: string, token: string | null): Promise<void> {
  await sendForAccount('PUT', `/accounts/${accountId}/legal-notice`, token)
}
