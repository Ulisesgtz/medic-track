import { ApiError, type ValidationErrorDetail } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { apiBase, type SubjectRef } from '../../shared/subject'
import type { IllnessChart, IllnessEntry, IllnessInput, IllnessList, ListOptions } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

/** The errors of the illness log's routes. The note, the symptoms and the temperature only ever travel in bodies. */
export class IllnessLogApiError extends ApiError<'plan_required' | 'limit' | 'validation_error' | 'not_found' | 'forbidden' | 'conflict' | 'unknown'> {
  /** The saved version, when somebody else corrected the entry first. */
  currentVersion?: number
}

interface ErrorBody {
  error?: string
  message?: string
  details?: ValidationErrorDetail[]
  currentVersion?: number
}

type Kind = IllnessLogApiError['kind']

/** status, the server's error code (any when undefined) and the kind they mean; the first match wins. */
const KINDS: [number, string | undefined, Kind][] = [
  [403, undefined, 'forbidden'],
  [404, undefined, 'not_found'],
  [400, 'validation_error', 'validation_error'],
  [409, 'illness_log_conflict', 'conflict'],
  [422, 'freemium_consultation_limit_exceeded', 'plan_required'],
  [422, 'illness_log_limit_exceeded', 'limit'],
]

/** Which kind of failure a status and the server's error code mean. */
function kindFor(status: number, error: string | undefined): Kind {
  return KINDS.find(([s, e]) => s === status && (e === undefined || e === error))?.[2] ?? 'unknown'
}

function errorFor(status: number, body: ErrorBody, fallback: string): IllnessLogApiError {
  const kind = kindFor(status, body.error)
  const e = new IllnessLogApiError(kind, body.message ?? fallback, kind === 'validation_error' ? body.details : undefined)
  if (kind === 'conflict') e.currentVersion = body.currentVersion
  return e
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown, fallback = 'Unexpected error'): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...withAuthHeader(token) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const json = res.status === 204 ? undefined : await res.json().catch(() => ({}))
  if (res.ok) return json as T
  throw errorFor(res.status, (json ?? {}) as ErrorBody, fallback)
}

const base = (subject: SubjectRef) => `${apiBase(subject)}/illness-log`

/** The page asked for, as an address: only ids, the cursor and the page size (never what was written). */
function listPath(subject: SubjectRef, options: ListOptions): string {
  const query = new URLSearchParams()
  if (options.before) query.set('before', options.before)
  if (options.limit) query.set('limit', String(options.limit))
  if (options.consultationId) query.set('consultationId', options.consultationId)
  const text = query.toString()
  return text ? `${base(subject)}?${text}` : base(subject)
}

export function fetchIllnessLog(subject: SubjectRef, options: ListOptions, token: string | null): Promise<IllnessList> {
  return call('GET', listPath(subject, options), token, undefined, 'Unexpected error fetching the illness log')
}

export function createEntry(subject: SubjectRef, input: IllnessInput, token: string | null): Promise<IllnessEntry> {
  return call('POST', base(subject), token, input, 'Unexpected error writing the entry')
}

export function updateEntry(subject: SubjectRef, id: string, input: IllnessInput, token: string | null): Promise<IllnessEntry> {
  return call('PUT', `${base(subject)}/${id}`, token, input, 'Unexpected error correcting the entry')
}

export function deleteEntry(subject: SubjectRef, id: string, expectedVersion: number, token: string | null): Promise<void> {
  return call('DELETE', `${base(subject)}/${id}`, token, { expectedVersion }, 'Unexpected error deleting the entry')
}

/** The temperature chart (the paid plan's; the server decides). The period is the visible range (instants, not health data); `null` = every temperature. */
export function fetchIllnessChart(subject: SubjectRef, range: { from: string; to: string } | null, token: string | null): Promise<IllnessChart> {
  const text = range ? `?${new URLSearchParams(range).toString()}` : ''
  return call('GET', `${base(subject)}/chart${text}`, token, undefined, 'Unexpected error fetching the chart')
}
