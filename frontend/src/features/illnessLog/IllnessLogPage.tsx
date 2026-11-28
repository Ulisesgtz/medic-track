import { Link, useNavigate } from 'react-router-dom'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { useLocalDay } from '../../shared/useLocalDay'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { dayKeyOf } from '../consultations/treatmentDays'
import { EntryRow } from './EntryRow'
import { groupByDay, type DayGroup } from './groupByDay'
import { ILLNESS } from './illnessLogText'
import { useIllnessLog } from './hooks'
import { IllnessChartBlock } from './IllnessChartBlock'
import { useIllnessScope, type IllnessScope } from './useIllnessScope'
import type { IllnessEntry } from './types'

const NO_SUBJECT = { kind: 'child', childId: '' } as const

/**
 * `/children/:childId/bitacora` (specs/082): everything the family wrote down — temperature, symptoms and notes with their hour —
 * from the newest, by day, a page at a time. Any plan sees the whole list. It only shows what was written and never qualifies it
 * (Principio I). Two designs by `useIsDesktop`, never mixed.
 */
export function IllnessLogPage() {
  const scope = useIllnessScope()
  const navigate = useNavigate()
  const { isDesktop } = useSidebarSession()
  const variant = isDesktop ? 'desktop' : 'phone'
  const local = useLocalDay().from
  const today = dayKeyOf(local.getFullYear(), local.getMonth(), local.getDate())
  const log = useIllnessLog(scope.subject ?? NO_SUBJECT, undefined, scope.subject !== undefined && !scope.missing)
  const entries = log.data?.pages.flatMap((p) => p.entries ?? []) ?? []
  const groups = groupByDay(entries, today)

  const add = scope.canWrite ? (
    <Link to={`${scope.basePath}/nueva`} className={`${pageHeaderButton('primary', variant, { tall: true })} ${isDesktop ? '' : 'w-full'}`}>
      {ILLNESS.addPlus}
    </Link>
  ) : undefined

  if (scope.missing) return <MissingPage scope={scope} desktop={isDesktop} />

  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={scope.backLabel}
      backTo={scope.backTo}
      title={ILLNESS.title}
      subtitle={scope.subtitle}
      actions={add}
      state={frameState(log, scope.subject)}
      errorWhat={ILLNESS.loadFailed}
      onRetry={() => void log.refetch()}
    >
      {log.isSuccess && scope.subject && (
        <>
          <IllnessChartBlock subject={scope.subject} free={scope.free} desktop={isDesktop} onViewPlans={() => navigate('/planes')} />
          <EntryList log={log} entries={entries} groups={groups} scope={scope} desktop={isDesktop} />
          <p className="text-[13px] leading-normal text-body">{ILLNESS.fixed}</p>
        </>
      )}
    </RoutinePageFrame>
  )
}

function MissingPage({ scope, desktop }: { scope: IllnessScope; desktop: boolean }) {
  return (
    <RoutinePageFrame isDesktop={desktop} childId={scope.childId} backLabel={ILLNESS.backHome} backTo="/home" title={ILLNESS.title}>
      <p role="alert" className="text-[16px] font-bold text-ink">
        {ILLNESS.gone}
      </p>
    </RoutinePageFrame>
  )
}

/** The frame's state while the log is read: failed, or still loading (also while the subject is not known). */
function frameState(log: { isError: boolean; isPending: boolean }, subject: unknown): 'error' | 'loading' | undefined {
  if (log.isError) return 'error'
  return log.isPending || !subject ? 'loading' : undefined
}

type Log = ReturnType<typeof useIllnessLog>

interface EntryListProps {
  log: Log
  entries: IllnessEntry[]
  groups: DayGroup[]
  scope: IllnessScope
  desktop: boolean
}

/** The entries by day, a page at a time; one sentence when there are none. */
function EntryList({ log, entries, groups, scope, desktop }: EntryListProps) {
  if (entries.length === 0) {
    return (
      <section aria-label={ILLNESS.list} className="flex flex-col items-start gap-3 rounded-[22px] bg-surface p-5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
        <p className="text-[16px] font-bold text-ink">{ILLNESS.empty}</p>
      </section>
    )
  }
  return (
    <section aria-label={ILLNESS.list} className={`flex flex-col ${desktop ? 'gap-5' : 'gap-4'}`}>
      {groups.map((group) => (
        <div key={group.day} className="flex flex-col gap-2">
          <h2 className="text-[13px] font-extrabold tracking-[0.08em] text-action uppercase">{group.label}</h2>
          <ul className="flex flex-col gap-2.5">
            {group.entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} editTo={scope.canWrite ? `${scope.basePath}/${entry.id}/editar` : undefined} consultationTo={(id) => `/consultations/${id}`} />
            ))}
          </ul>
        </div>
      ))}
      {log.hasNextPage && (
        <button
          type="button"
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
          className="min-h-11 cursor-pointer self-start rounded-2xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:opacity-60"
        >
          {log.isFetchingNextPage ? ILLNESS.loadingMore : ILLNESS.loadMore}
        </button>
      )}
    </section>
  )
}
