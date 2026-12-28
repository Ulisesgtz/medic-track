import { useConnectivity } from '../../shared/offline/connectivity'
import { useLegalDocument } from './useLegal'
import type { LegalDocumentName } from './api'

/** One document and what to draw while it is not here: the copy the phone kept wins over being offline. */
export function useDocumentState(name: LegalDocumentName) {
  const query = useLegalDocument(name)
  const offline = useConnectivity() === 'offline'
  const status = query.data ? 'ready' : offline ? 'offline' : query.isError ? 'error' : 'loading'
  return { status, data: query.data, retry: () => void query.refetch() } as const
}
