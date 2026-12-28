import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useConnectivity } from '../../shared/offline/connectivity'
import { useLegalDocument } from './useLegal'
import type { LegalDocumentName } from './api'

/**
 * One document and what to draw while it is not here: the copy the phone kept wins over being offline.
 *
 * With `expected` (read from the acceptance boxes: the version that would be accepted), only that version counts, so nobody reads
 * one text and accepts another (specs/111, FR-012). A fresh answer of a different version means the boxes' versions are old.
 */
export function useDocumentState(name: LegalDocumentName, expected?: string) {
  const query = useLegalDocument(name)
  const offline = useConnectivity() === 'offline'
  const data = expected && query.data?.version !== expected ? undefined : query.data
  // Failed, or answered with another version and nothing else on its way.
  const failed = query.isError || (!!query.data && !query.isFetching)
  const status = data ? 'ready' : offline ? 'offline' : failed ? 'error' : 'loading'

  const fresh = query.isFetchedAfterMount && !query.isFetching && !query.isError
  const other = expected && fresh && query.data?.version !== expected ? query.data?.version : undefined
  useAskForCurrentVersions(other && `${name}|${expected}|${other}`)

  return { status, data, retry: () => void query.refetch() } as const
}

/** Asks `/legal/current` again, only once for each mismatch seen, so it can never loop. */
function useAskForCurrentVersions(mismatch: string | undefined) {
  const queryClient = useQueryClient()
  const asked = useRef('')
  useEffect(() => {
    if (!mismatch || asked.current === mismatch) return
    asked.current = mismatch
    void queryClient.invalidateQueries({ queryKey: ['legal', 'current'] })
  }, [mismatch, queryClient])
}
