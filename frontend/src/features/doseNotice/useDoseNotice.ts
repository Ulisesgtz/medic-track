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

function problemOf(error: unknown): NoticeProblem {
  if (error instanceof NoticeApiError && error.kind === 'expired') return 'expired'
  if (error instanceof NoticeApiError && error.kind === 'unavailable') return 'unavailable'
  return 'unread'
}

/** One reminder per id: a screen that gets another id starts over (the page keys it by the id). */
export function useDoseNotice(id: string) {
  const queryClient = useQueryClient()
  const [payload, setPayload] = useState<ReminderPayload | null | undefined>(undefined)
  const [state, setState] = useState<DoseState | null>(null)
  const [problem, setProblem] = useState<NoticeProblem | null>(null)
  const [markError, setMarkError] = useState<string | null>(null)
  const [marking, setMarking] = useState(false)

  useEffect(() => {
    let current = true
    void takeNoticeOnce(id).then(async (found) => {
      if (!current) return
      const usable = found?.actionToken ? found : null
      setPayload(usable)
      if (!usable?.actionToken) return
      try {
        const read = await fetchDoseState(usable.actionToken)
        if (current) setState(read)
      } catch (error) {
        if (current) setProblem(problemOf(error))
      }
    })
    return () => {
      current = false
    }
  }, [id])

  const mark = useCallback(async () => {
    const token = payload?.actionToken
    if (!token || marking) return
    setMarking(true)
    setMarkError(null)
    try {
      setState(await markFromNotice(token))
      setProblem(null)
      for (const root of REFRESHED_AFTER_A_MARK) void queryClient.invalidateQueries({ queryKey: [root] })
    } catch (error) {
      if (error instanceof OfflineError) setMarkError(MARK_NEEDS_CONNECTION)
      else if (error instanceof NoticeApiError && error.kind !== 'unknown') setProblem(problemOf(error))
      else setMarkError(NOTICE.markFailed)
    } finally {
      setMarking(false)
    }
  }, [payload, marking, queryClient])

  return { payload, state, problem, markError, marking, mark }
}
