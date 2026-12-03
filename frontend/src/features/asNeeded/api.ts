import { ApiError } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { apiBase, type SubjectRef } from '../../shared/subject'
import type { AsNeededItem, GivenDose } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

/** What went wrong registering, correcting or deleting a given dose, by the contract's code (specs/095 contracts/api.md). */
export class AsNeededApiError extends ApiError<
  'future' | 'before_consultation' | 'note_too_long' | 'invalid_date' | 'not_as_needed' | 'record_only' | 'medication_ended' | 'limit' | 'forbidden' | 'not_found' | 'unknown'
> {}

/** What the family says: when it was given, an optional note and the phone's zone. The note only travels in the body. */
export interface GivenInput {
  givenAt: string
  note: string | null
  utcOffsetMinutes: number
}

function givenUrl(consultationId: string, medicationId: string, givenId?: string): string {
  const base = `${API_BASE_URL}/consultations/${consultationId}/medications/${medicationId}/given`
  return givenId ? `${base}/${givenId}` : base
}

const FIELD_KINDS: Record<string, AsNeededApiError['kind']> = {
  'givenAt:future': 'future',
  'givenAt:before_consultation': 'before_consultation',
  'givenAt:required': 'invalid_date',
  'note:too_long': 'note_too_long',
  'medicationId:not_as_needed': 'not_as_needed',
  'medicationId:record_only': 'record_only',
}

const STATUS_KINDS: Record<number, AsNeededApiError['kind']> = { 403: 'forbidden', 404: 'not_found', 409: 'medication_ended', 422: 'limit' }

/** The error of a failed answer: a 400 by its first field code, the rest by status. */
async function failureOf(res: Response): Promise<AsNeededApiError> {
  const body = await res.json().catch(() => ({}))
  if (res.status === 400) {
    const detail = (body.details ?? [])[0] as { field: string; message: string } | undefined
    const kind = detail ? FIELD_KINDS[`${detail.field}:${detail.message}`] : undefined
    return new AsNeededApiError(kind ?? 'unknown', body.message ?? 'Invalid request')
  }
  return new AsNeededApiError(STATUS_KINDS[res.status] ?? 'unknown', body.message ?? 'Unexpected error')
}

async function send(method: string, url: string, body: GivenInput | null, token: string | null): Promise<Response> {
  return fetch(url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...withAuthHeader(token) },
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function recordGiven(consultationId: string, medicationId: string, input: GivenInput, token: string | null): Promise<GivenDose> {
  const res = await send('POST', givenUrl(consultationId, medicationId), input, token)
  if (res.ok) return (await res.json()) as GivenDose
  throw await failureOf(res)
}

export async function updateGiven(consultationId: string, medicationId: string, givenId: string, input: GivenInput, token: string | null): Promise<GivenDose> {
  const res = await send('PATCH', givenUrl(consultationId, medicationId, givenId), input, token)
  if (res.ok) return (await res.json()) as GivenDose
  throw await failureOf(res)
}

export async function deleteGiven(consultationId: string, medicationId: string, givenId: string, token: string | null): Promise<void> {
  const res = await send('DELETE', givenUrl(consultationId, medicationId, givenId), null, token)
  if (!res.ok) throw await failureOf(res)
}

/** The «En caso de» medications in use of a child or a person (GET …/as-needed); nothing travels but the id in the address. */
export async function fetchAsNeeded(subject: SubjectRef, token: string | null): Promise<AsNeededItem[]> {
  const res = await send('GET', `${API_BASE_URL}${apiBase(subject)}/as-needed`, null, token)
  if (!res.ok) throw await failureOf(res)
  return ((await res.json()) as { items: AsNeededItem[] }).items
}
