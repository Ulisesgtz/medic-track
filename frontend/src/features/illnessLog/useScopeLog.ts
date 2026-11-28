import { useIllnessLog } from './hooks'
import type { IllnessScope } from './useIllnessScope'
import type { IllnessEntry } from './types'

const NO_SUBJECT = { kind: 'child', childId: '' } as const

/** The log of the scope's subject, asked only once the subject is known and not gone, and every entry of the pages read so far. */
export function useScopeLog(scope: IllnessScope) {
  const log = useIllnessLog(scope.subject ?? NO_SUBJECT, undefined, scope.subject !== undefined && !scope.missing)
  const entries: IllnessEntry[] = log.data?.pages.flatMap((p) => p.entries ?? []) ?? []
  return { log, entries }
}
