import { ApiError, type ValidationErrorDetail } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { apiBase, type SubjectRef } from '../../shared/subject'
import type { CreateDocumentInput, DocumentDetail, DocumentList, UpdateDocumentInput } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

/** The errors of the documents' routes. Titles, notes and links only ever travel in bodies, never in an address. */
export class DocumentApiError extends ApiError<'plan' | 'conflict' | 'storage' | 'validation' | 'limit' | 'notFound' | 'forbidden' | 'unknown'> {
  /** The saved version, when somebody else corrected the document first. */
  currentVersion?: number
}

interface ErrorBody {
  error?: string
  message?: string
  details?: ValidationErrorDetail[]
  currentVersion?: number
}

type Kind = DocumentApiError['kind']

const LIMIT_CODES = ['document_limit_exceeded', 'file_limit_exceeded', 'link_limit_exceeded', 'pending_upload_limit_exceeded']

/** status, the server's error code (any when undefined) and the kind they mean; the first match wins. */
const KINDS: [number, string | undefined, Kind][] = [
  [403, undefined, 'forbidden'],
  [404, undefined, 'notFound'],
  [400, 'validation_error', 'validation'],
  [409, 'document_conflict', 'conflict'],
  [422, 'freemium_consultation_limit_exceeded', 'plan'],
  [503, 'photo_storage_unavailable', 'storage'],
]

export function kindFor(status: number, error: string | undefined): Kind {
  if (status === 422 && error !== undefined && LIMIT_CODES.includes(error)) return 'limit'
  return KINDS.find(([s, e]) => s === status && (e === undefined || e === error))?.[2] ?? 'unknown'
}

/** The error of an answer that was not ok; `body` is whatever JSON came back (maybe nothing). */
export function errorFor(status: number, body: ErrorBody, fallback: string): DocumentApiError {
  const kind = kindFor(status, body.error)
  const e = new DocumentApiError(kind, body.message ?? fallback, kind === 'validation' ? body.details : undefined)
  if (kind === 'conflict') e.currentVersion = body.currentVersion
  return e
}

async function send(method: string, path: string, token: string | null, body?: unknown): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...withAuthHeader(token) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown, fallback = 'Unexpected error'): Promise<T> {
  const res = await send(method, path, token, body)
  const json = res.status === 204 ? undefined : await res.json().catch(() => ({}))
  if (res.ok) return json as T
  throw errorFor(res.status, (json ?? {}) as ErrorBody, fallback)
}

const base = (subject: SubjectRef) => `${apiBase(subject)}/documents`

export function fetchDocuments(subject: SubjectRef, token: string | null): Promise<DocumentList> {
  return call('GET', base(subject), token, undefined, 'Unexpected error fetching the documents')
}

export function fetchDocument(subject: SubjectRef, id: string, token: string | null): Promise<DocumentDetail> {
  return call('GET', `${base(subject)}/${id}`, token, undefined, 'Unexpected error fetching the document')
}

export function createDocument(subject: SubjectRef, input: CreateDocumentInput, token: string | null): Promise<DocumentDetail> {
  return call('POST', base(subject), token, input, 'Unexpected error saving the document')
}

export function updateDocument(subject: SubjectRef, id: string, input: UpdateDocumentInput, token: string | null): Promise<DocumentDetail> {
  return call('PUT', `${base(subject)}/${id}`, token, input, 'Unexpected error correcting the document')
}

export function deleteDocument(subject: SubjectRef, id: string, token: string | null): Promise<void> {
  return call('DELETE', `${base(subject)}/${id}`, token, undefined, 'Unexpected error deleting the document')
}

/** Takes a file out of the waiting zone before the document is saved («Quitar»). */
export function deleteUpload(subject: SubjectRef, uploadId: string, token: string | null): Promise<void> {
  return call('DELETE', `${apiBase(subject)}/document-uploads/${uploadId}`, token, undefined, 'Unexpected error removing the file')
}

/** The bytes of one file (the app opens it itself so the session travels in a header, never in an address). */
export async function fetchDocumentFile(subject: SubjectRef, documentId: string, fileId: string, token: string | null): Promise<Blob> {
  const res = await send('GET', `${base(subject)}/${documentId}/files/${fileId}`, token)
  if (res.ok) return res.blob()
  throw errorFor(res.status, (await res.json().catch(() => ({}))) as ErrorBody, 'Unexpected error opening the file')
}
