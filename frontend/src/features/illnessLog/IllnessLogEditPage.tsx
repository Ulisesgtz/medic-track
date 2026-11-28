import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { useSidebarSession } from '../home/useSidebarSession'
import { IllnessEntryEditor } from './IllnessEntryEditor'
import { useIllnessLog } from './hooks'
import { ILLNESS } from './illnessLogText'
import { useIllnessScope } from './useIllnessScope'

const NO_SUBJECT = { kind: 'child', childId: '' } as const

/**
 * `/children/:childId/bitacora/:entryId/editar`, `/yo/bitacora/:entryId/editar` (specs/082 US3): «Corregir». The API has no route for
 * one entry, so the page finds it in the log's pages (asking the next page while it is not there). Only who can edit it — who can do
 * everything, or wrote it — gets the form; anybody else a sentence. An entry that is gone says so.
 */
export function IllnessLogEditPage() {
  const { entryId = '' } = useParams<{ entryId: string }>()
  const scope = useIllnessScope()
  const { isDesktop } = useSidebarSession()
  const log = useIllnessLog(scope.subject ?? NO_SUBJECT, undefined, scope.subject !== undefined && !scope.missing)
  const entries = log.data?.pages.flatMap((p) => p.entries ?? []) ?? []
  const entry = entries.find((e) => e.id === entryId)

  useEffect(() => {
    if (!entry && log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage()
  }, [entry, log])

  if (entry && entry.canEdit)
    return (
      <IllnessEntryEditor
        key={entry.id}
        scope={scope}
        entry={entry}
        reread={async () => (await log.refetch()).data?.pages.flatMap((p) => p.entries).find((e) => e.id === entryId)}
      />
    )

  const message = entry ? ILLNESS.cannotEdit : log.isError || scope.missing ? ILLNESS.gone : log.isSuccess && !log.hasNextPage ? ILLNESS.notFound : null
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
