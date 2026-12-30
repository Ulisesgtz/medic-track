import { useQueryClient } from '@tanstack/react-query'
import { orderForReading } from './boxReader/geometry'
import type { DetectedWord } from './boxReader/types'
import { useCabinet } from './hooks'
import { matchKnown, tokenLines } from './parseMedicineText'

// specs/113 FR-014: a name the family already wrote that shows among the photo's words. Offered, never set by itself.

/** The names of the cabinet and of the medications of the consultations already in the cache (no new request for those). */
export function useKnownName(words: DetectedWord[], ownerId: string | undefined): string | undefined {
  const queryClient = useQueryClient()
  const cabinet = useCabinet(ownerId)
  if (words.length === 0) return undefined
  const written = queryClient.getQueriesData<{ medications?: { name: string }[] }>({ queryKey: ['consultation'] }).flatMap(([, d]) => d?.medications?.map((m) => m.name) ?? [])
  const known = [...(cabinet.data?.items.map((i) => i.name) ?? []), ...written].map((name) => name.trim()).filter(Boolean)
  return matchKnown(tokenLines('', orderForReading(words)), known)?.slice(0, 120)
}
