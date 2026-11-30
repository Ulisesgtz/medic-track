import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { OfflineError } from '../../shared/offline/connectivity'
import { MARK_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import type { ReminderPayload } from '../reminders/notification'
import { fetchDoseState, markFromNotice, NoticeApiError, type DoseState } from './api'
import { NOTICE } from './doseNoticeText'
import { takeNoticeOnce } from './noticeStore'
import type { NoticeProblem } from './noticeView'

// specs/085: the state of the screen of a tapped reminder. The reminder comes from the cache the service worker saved it in; the state
// of the dose and the mark go through the reminder's own token. Every screen that shows the dose asks again when it is next opened.
const REFRESHED_AFTER_A_MARK = ['consultation', 'overview', 'routines', 'routine', 'child-device']

/** Everything the screen knows. `payload` is `undefined` while the reminder is read and `null` when there is none. */
interface Known {
  payload: ReminderPayload | null | undefined
  state: DoseState | null
  problem: NoticeProblem | null
  markError: string | null
}

const START: Known = { payload: undefined, state: null, problem: null, markError: null }

function problemOf(error: unknown): NoticeProblem {
  if (error instanceof NoticeApiError && error.kind === 'expired') return 'expired'
  if (error instanceof NoticeApiError && error.kind === 'unavailable') return 'unavailable'
  return 'unread'
}

/** The reminder of an id and, with its token, the state of its dose. */
async function readNotice(id: string): Promise<Known> {
  const found = await takeNoticeOnce(id)
  if (!found?.actionToken) return { ...START, payload: null }
  try {
    return { ...START, payload: found, state: await fetchDoseState(found.actionToken) }
  } catch (error) {
    return { ...START, payload: found, problem: problemOf(error) }
  }
}

/** What a refused mark changes: no connection or a failure leaves the dose as it was and says so; a 403 or a 409 says what it is. */
function markFailure(error: unknown): Pick<Known, 'markError'> | Pick<Known, 'problem' | 'markError'> {
  if (error instanceof OfflineError) return { markError: MARK_NEEDS_CONNECTION }
  if (error instanceof NoticeApiError && error.kind !== 'unknown') return { problem: problemOf(error), markError: null }
  return { markError: NOTICE.markFailed }
}

/** Marks the dose with the reminder's token; `onMarked` is told when the server did. */
async function markNotice(known: Known, token: string, onMarked: () => void): Promise<Known> {
  try {
    const state = await markFromNotice(token)
    onMarked()
    return { ...known, state, problem: null, markError: null }
  } catch (error) {
    return { ...known, ...markFailure(error) }
  }
}

/** One reminder per id: a screen that gets another id starts over (the page keys it by the id). */
export function useDoseNotice(id: string) {
  const queryClient = useQueryClient()
  const [known, setKnown] = useState<Known>(START)
  const [marking, setMarking] = useState(false)

  useEffect(() => {
    let current = true
    void readNotice(id).then((next) => current && setKnown(next))
    return () => {
      current = false
    }
  }, [id])

  const token = known.payload?.actionToken
  const mark = useCallback(async () => {
    if (!token || marking) return
    setMarking(true)
    const onMarked = () => REFRESHED_AFTER_A_MARK.forEach((root) => void queryClient.invalidateQueries({ queryKey: [root] }))
    setKnown(await markNotice(known, token, onMarked))
    setMarking(false)
  }, [token, marking, known, queryClient])

  return { ...known, marking, mark }
}
