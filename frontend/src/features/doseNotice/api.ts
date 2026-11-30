import { ApiError } from '../../shared/apiError'

// specs/085 (contracts/api.md): the screen of a tapped reminder talks to the API with the reminder's own token — the same one its
// «Tomada» button sends. It goes in the BODY, never in an address. The installed `fetch` (specs/067) refuses these calls without a
// connection with an `OfflineError`, which the screen tells apart from the rest.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

/** What the API says about the dose of a reminder: its state and who marked it. Never the medication or the child. */
export interface DoseState {
  status: 'pending' | 'due' | 'taken' | 'unregistered' | 'canceled'
  kind: 'medication' | 'supplement' | 'activity'
  scheduledAt: string
  takenBy: { name: string; at: string } | null
  mine: boolean
}

/** `expired`: 403, the token no longer works. `unavailable`: 409, the dose was canceled. */
export type NoticeErrorKind = 'expired' | 'unavailable' | 'unknown'

export class NoticeApiError extends ApiError<NoticeErrorKind> {}

async function post(path: string, token: string): Promise<DoseState> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  if (res.status === 403) throw new NoticeApiError('expired', 'This reminder has expired')
  if (res.status === 409) throw new NoticeApiError('unavailable', 'This dose is no longer available')
  if (!res.ok) throw new NoticeApiError('unknown', 'Unexpected error')
  return (await res.json()) as DoseState
}

export const fetchDoseState = (token: string) => post('/reminders/actions/status', token)

export const markFromNotice = (token: string) => post('/reminders/actions/taken', token)
