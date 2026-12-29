// The 409s that close the app to the session. specs/070: an account scheduled for deletion gets `account_deletion_pending` on every
// route but a few; specs/111: one that has not accepted the current Terms and privacy notice gets `legal_acceptance_pending`. When a
// screen that was already open asks something and gets one, the app reads the account again and shows the matching screen.

/** The event the tracked fetch fires when the API says the session's account is paused. */
export const ACCOUNT_PAUSED_EVENT = 'peditrack:account-paused'

/** The one for an account with an acceptance pending (specs/111). */
export const LEGAL_PENDING_EVENT = 'peditrack:legal-pending'

const EVENTS: Record<string, string> = {
  account_deletion_pending: ACCOUNT_PAUSED_EVENT,
  legal_acceptance_pending: LEGAL_PENDING_EVENT,
}

/** Looks at a 409 (a clone of the response: the caller still reads its own body) and fires the event if it is one of the two. */
export async function noticeAccountPause(response: Response): Promise<void> {
  if (response.status !== 409) return
  try {
    const body = (await response.json()) as { error?: string }
    const event = EVENTS[body.error ?? '']
    if (event) window.dispatchEvent(new Event(event))
  } catch {
    // Not JSON: neither of them.
  }
}
