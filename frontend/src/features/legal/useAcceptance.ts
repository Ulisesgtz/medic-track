import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { buildAcceptance, firstMissing, isOutdated, NONE_CHECKED, versionKey, type Checks, type ConsentKey } from './acceptance'
import { useLegalCurrent } from './useLegal'
import type { LegalAcceptance } from './api'

/**
 * The state of the three boxes (specs/111, ui.md §1), shared by every place that creates an account. A tick belongs to the versions
 * that were on screen: if they change, it no longer counts.
 */
export function useAcceptance() {
  const query = useLegalCurrent()
  const queryClient = useQueryClient()
  const current = query.data
  const key = current ? versionKey(current) : ''
  const [ticked, setTicked] = useState<{ key: string; checks: Checks }>({ key: '', checks: NONE_CHECKED })
  const [showMissing, setShowMissing] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const inputs = useRef<Partial<Record<ConsentKey, HTMLInputElement | null>>>({})

  const checks = ticked.key === key ? ticked.checks : NONE_CHECKED

  /** At submit: the acceptance to send, or `null` after pointing at what is missing. */
  function check(): LegalAcceptance | null {
    if (!current) return null
    const missing = firstMissing(checks)
    setShowMissing(!!missing)
    if (missing) {
      inputs.current[missing]?.focus()
      return null
    }
    setOutdated(false)
    return buildAcceptance(current, checks)
  }

  /** After a failed send: with a version that is no longer the current one, start over with the new texts. */
  const rejected = useCallback(
    (error: unknown) => {
      if (!isOutdated(error)) return false
      setTicked({ key: '', checks: NONE_CHECKED })
      setShowMissing(false)
      setOutdated(true)
      void queryClient.resetQueries({ queryKey: ['legal'] })
      return true
    },
    [queryClient],
  )

  return {
    current,
    checks,
    showMissing,
    changed: outdated || (ticked.key !== '' && key !== '' && ticked.key !== key),
    failed: !current && (query.isError || query.fetchStatus === 'paused'),
    retry: () => void query.refetch(),
    set: (name: ConsentKey, value: boolean) => setTicked({ key, checks: { ...checks, [name]: value } }),
    register: (name: ConsentKey) => (input: HTMLInputElement | null) => {
      inputs.current[name] = input
    },
    check,
    rejected,
  }
}

export type Acceptance = ReturnType<typeof useAcceptance>
