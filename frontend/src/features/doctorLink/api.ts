import { ApiError } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import type { CreatedDoctorLink, DoctorLink, DoctorLinkInput, DoctorLinkListing, DoctorView } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export type DoctorLinkErrorKind = 'invalid' | 'limit' | 'ended' | 'plan_required' | 'forbidden' | 'not_found' | 'unknown'

export class DoctorLinkError extends ApiError<DoctorLinkErrorKind> {}

interface ErrorBody {
  error?: string
  reason?: string
  message?: string
}

const KIND_BY_STATUS: Record<number, DoctorLinkErrorKind> = { 400: 'invalid', 403: 'forbidden', 404: 'not_found' }

function kindOf(status: number, body: ErrorBody): DoctorLinkErrorKind {
  if (status === 409 && body.error === 'doctor_link_limit') return 'limit'
  if (status === 409 && body.error === 'doctor_link_ended') return 'ended'
  const plan = body.error === 'freemium_consultation_limit_exceeded' && body.reason === 'doctor_link'
  if (status === 422 && plan) return 'plan_required'
  return KIND_BY_STATUS[status] ?? 'unknown'
}

export const errorFor = (status: number, body: ErrorBody) => new DoctorLinkError(kindOf(status, body), body.message ?? 'Unexpected error')

/** The address the doctor opens: the token goes in the `#`, which the browser never sends to any server. */
export const doctorLinkUrl = (origin: string, token: string) => `${origin}/medico#${token}`

/** POST /children/{childId}/doctor-links: the note only ever travels in the body, never in an address. */
export async function createDoctorLink(childId: string, body: DoctorLinkInput, token: string | null): Promise<CreatedDoctorLink> {
  const res = await fetch(`${API_BASE_URL}/children/${childId}/doctor-links`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw errorFor(res.status, json as ErrorBody)
  return json as CreatedDoctorLink
}

/** GET /children/{childId}/doctor-links: the links in force and those that ended recently. Any plan. */
export async function listDoctorLinks(childId: string, token: string | null): Promise<DoctorLinkListing> {
  const res = await fetch(`${API_BASE_URL}/children/${childId}/doctor-links`, { headers: withAuthHeader(token) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw errorFor(res.status, json as ErrorBody)
  return json as DoctorLinkListing
}

/** POST /children/{childId}/doctor-links/{linkId}/revoke: cuts it at once; cutting twice is cutting once. Any plan. */
export async function revokeDoctorLink(childId: string, linkId: string, token: string | null): Promise<DoctorLink> {
  const res = await fetch(`${API_BASE_URL}/children/${childId}/doctor-links/${linkId}/revoke`, { method: 'POST', headers: withAuthHeader(token) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw errorFor(res.status, json as ErrorBody)
  return (json as { link: DoctorLink }).link
}

/** What opening a link gives: the record, «ya no está disponible» (the one 404, whatever the reason) or no connection. */
export type ViewResult = { kind: 'ok'; view: DoctorView } | { kind: 'unavailable' } | { kind: 'offline' }

/**
 * POST /doctor-links/view: the doctor has no session, so NO authorization header goes; the token travels in the body (never in the
 * address, so no server log or history keeps it) and nothing is cached (`no-store`). Only the server's 404 means «unavailable»; a
 * network failure or any other answer is something to try again, not a verdict on the link.
 */
export async function viewDoctorLink(token: string): Promise<ViewResult> {
  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}/doctor-links/view`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    return { kind: 'offline' }
  }
  if (res.status === 404) return { kind: 'unavailable' }
  if (!res.ok) return { kind: 'offline' }
  try {
    return { kind: 'ok', view: (await res.json()) as DoctorView }
  } catch {
    return { kind: 'offline' }
  }
}
