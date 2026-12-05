import { Navigate, useNavigate } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { formatDateShortNoPad } from '../../shared/date'
import { needsConnection } from '../../shared/offline/queryView'
import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { BackToListNotice, Plain } from './DoctorParts'
import { card } from './doctorStyles'
import { DOCTORS, addNameLabel, namedConsultations, namesCount } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { useUnlinkedNames } from './hooks'
import type { DoctorFormState, UnlinkedName } from './types'

const outline =
  'inline-flex min-h-11 flex-none cursor-pointer items-center justify-center rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint'

/** One name as the family wrote it, with how many consultations carry it and «Agregar» (the form opens with it; the router's state carries it). */
function NameRow({ item, desktop, first }: { item: UnlinkedName; desktop: boolean; first: boolean }) {
  const navigate = useNavigate()
  const add = () => {
    const state: DoctorFormState = { fromNames: { name: item.name, count: item.count, consultationIds: item.consultationIds } }
    navigate('/doctores/nuevo', { state })
  }
  return (
    <div className={`flex min-h-[68px] items-center justify-between gap-3 py-2.5 ${desktop ? 'px-5' : 'px-4'} ${first ? '' : 'border-t border-hint-edge'}`}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[16px] font-extrabold text-ink [overflow-wrap:anywhere]">{item.name}</span>
        <span className="text-[14px] text-body">{namedConsultations(item.count, formatDateShortNoPad(item.lastDate))}</span>
      </div>
      <button type="button" aria-label={addNameLabel(item.name)} onClick={add} className={outline}>
        {DOCTORS.addName}
      </button>
    </div>
  )
}

function Names({ names, desktop }: { names: UnlinkedName[]; desktop: boolean }) {
  return (
    <>
      <p role="note" className="rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-3 text-[14px] leading-normal text-body">
        {DOCTORS.fromNamesNote}
      </p>
      <span className={`font-bold text-ink ${desktop ? 'text-[15px]' : 'text-[14px]'}`}>{namesCount(names.length)}</span>
      <div className={`${card} overflow-hidden`}>
        {names.map((n, i) => (
          <NameRow key={n.name} item={n} desktop={desktop} first={i === 0} />
        ))}
      </div>
    </>
  )
}

type NamesQuery = ReturnType<typeof useUnlinkedNames>

/** What the header shows while the names load or when they cannot be read. */
function loadState(query: NamesQuery) {
  if (query.isError && query.data === undefined && !needsConnection(query)) return 'error' as const
  return query.isPending ? ('loading' as const) : undefined
}

/**
 * `/doctores/desde-consultas` (specs/099, mock F): the names written in consultations that are not in the directory, one row each with
 * «Agregar». «Dr Pérez» and «Dr. Perez» are two rows: the app never joins names by itself. Only who can add doctors comes here; the
 * rest goes back to the list. Nothing is sent from this screen: «Agregar» opens the form with the name.
 */
export function ImportNamesPage() {
  const { isDesktop: desktop } = useSidebarSession()
  const accountQuery = useCurrentAccount()
  const access = doctorsAccess(accountQuery.data)
  const query = useUnlinkedNames(access.ownerId, access.canEdit)
  if (accountQuery.data && !access.canEdit) return <Navigate to="/doctores" replace />
  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo="/doctores"
      title={DOCTORS.fromNamesTitle}
      subtitle={DOCTORS.fromNamesSubtitle}
      state={loadState(query)}
      errorWhat={DOCTORS.fromNamesLoadFailed}
      onRetry={() => void query.refetch()}
      phoneContent="gap-4 pt-1"
    >
      <Plain>
        {needsConnection(query) && <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>}
        {query.data && (query.data.length === 0 ? <BackToListNotice text={DOCTORS.fromNamesEmpty} /> : <Names names={query.data} desktop={desktop} />)}
      </Plain>
    </RoutinePageFrame>
  )
}
