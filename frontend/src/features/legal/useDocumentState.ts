import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useConnectivity } from '../../shared/offline/connectivity'
import { useLegalDocument } from './useLegal'
import type { LegalDocumentName } from './api'

type DocumentQuery = ReturnType<typeof useLegalDocument>

/** What may be shown of what is here: with `expected`, only that version. */
const usable = (query: DocumentQuery, expected: string | undefined) =>
  expected && query.data?.version !== expected ? undefined : query.data

/** What to draw while there is nothing to show: a copy of another version with nothing else on its way counts as a failure. */
function documentStatus(query: DocumentQuery, data: DocumentQuery['data'], offline: boolean) {
  if (data) return 'ready'
  if (offline) return 'offline'
  return query.isError || (query.data && !query.isFetching) ? 'error' : 'loading'
}

/** The version a fresh answer brought when it is not the expected one. */
function otherVersion(query: DocumentQuery, expected: string | undefined) {
  if (!expected || !query.isFetchedAfterMount || query.isFetching || query.isError) return undefined
  return query.data?.version === expected ? undefined : query.data?.version
}

/**
 * One document and what to draw while it is not here: the copy the phone kept wins over being offline.
 *
 * With `expected` (read from the acceptance boxes: the version that would be accepted), only that version counts, so nobody reads
 * one text and accepts another (specs/111, FR-012). A fresh answer of a different version means the boxes' versions are old.
 */
export function useDocumentState(name: LegalDocumentName, expected?: string) {
  const query = useLegalDocument(name)
  const offline = useConnectivity() === 'offline'
  const data = usable(query, expected)
  const other = otherVersion(query, expected)
  useAskForCurrentVersions(other && `${name}|${expected}|${other}`)

  return { status: documentStatus(query, data, offline), data, retry: () => void query.refetch() } as const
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
