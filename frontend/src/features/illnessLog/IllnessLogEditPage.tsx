import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { useSidebarSession } from '../home/useSidebarSession'
import { IllnessEntryEditor } from './IllnessEntryEditor'
import { ILLNESS } from './illnessLogText'
import { useIllnessScope, type IllnessScope } from './useIllnessScope'
import { useScopeLog } from './useScopeLog'
import type { IllnessEntry } from './types'

/**
 * The entry the page corrects. The API has no route for one entry, so it is found in the log's pages, asking the next page while it
 * is not there; `reread` reads the log again and answers the entry as it is saved now.
 */
function useEntryFinder(scope: IllnessScope, entryId: string) {
  const { log, entries } = useScopeLog(scope)
  const entry = entries.find((e) => e.id === entryId)
  useEffect(() => {
    if (!entry && log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage()
  }, [entry, log])
  const reread = async (): Promise<IllnessEntry | undefined> => (await log.refetch()).data?.pages.flatMap((p) => p.entries).find((e) => e.id === entryId)
  return { entry, reread, log }
}

/** What the page says instead of the form: nothing while it is still looking (then the frame shows it loading). */
function whyNoForm(entry: IllnessEntry | undefined, scope: IllnessScope, log: { isError: boolean; isSuccess: boolean; hasNextPage: boolean }): string | null {
  if (entry) return ILLNESS.cannotEdit
  if (log.isError || scope.missing) return ILLNESS.gone
  return log.isSuccess && !log.hasNextPage ? ILLNESS.notFound : null
}

/**
 * `/children/:childId/bitacora/:entryId/editar`, `/yo/bitacora/:entryId/editar` (specs/082 US3): «Corregir». Only who can edit it — who
 * can do everything, or wrote it — gets the form; anybody else a sentence. An entry that is gone says so.
 */
export function IllnessLogEditPage() {
  const { entryId = '' } = useParams<{ entryId: string }>()
  const scope = useIllnessScope()
  const { isDesktop } = useSidebarSession()
  const { entry, reread, log } = useEntryFinder(scope, entryId)

  if (entry?.canEdit) return <IllnessEntryEditor key={entry.id} scope={scope} entry={entry} reread={reread} />

  const message = whyNoForm(entry, scope, log)
  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={ILLNESS.backLog}
      backTo={scope.basePath}
      title={ILLNESS.editTitle}
      subtitle={scope.subtitle}
      state={message ? undefined : 'loading'}
    >
      {message && (
        <p role="alert" className="text-[16px] font-bold text-ink">
          {message}
        </p>
      )}
    </RoutinePageFrame>
  )
}
