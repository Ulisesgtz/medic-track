import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useShownQuery } from '../../shared/marks/usePendingMarks'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '../../shared/ui/PageHeader'
import { SectionIndex } from '../../shared/ui/SectionIndex'
import { ChildDetailFrame } from '../childDetail/ChildDetailFrame'
import { childDetailSlots } from '../childDetail/childDetailSlots'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { useLocalDay } from '../../shared/useLocalDay'
import { AppShell } from '../home/AppShell'
import { useSidebarSession } from '../home/useSidebarSession'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useChildAccess } from '../family/useChildAccess'
import { NextAppointmentCompact } from '../appointments/NextAppointmentCompact'
import { ChildTodayCard } from '../childDetail/ChildTodayCard'
import { CartillaSection, ConsultationsSection, DaySummaryCard, MoreRows, TreatmentCard } from '../childDetail/ChildDetailParts'
import { CHILD, childSubtitle } from '../childDetail/childDetailText'
import { MergedLine } from '../family/merge/MergedLine'
import { ChildRecordSection } from '../childRecord/ChildRecordSection'
import { RECORD } from '../childRecord/recordText'
import { GrowthSection } from '../growth/GrowthSection'
import { IllnessLogSection } from '../illnessLog/IllnessLogSection'
import { DocumentsSection } from '../documents/DocumentsSection'
import { DOCS } from '../documents/documentText'
import { ILLNESS } from '../illnessLog/illnessLogText'
import { GROWTH } from '../growth/growthText'
import { AsNeededBlock } from '../asNeeded/AsNeededBlock'
import { RegistroCompacto } from '../supplements/RegistroCompacto'
import { fetchChildOverview, fetchConsultations, ConsultationApiError } from './api'
import { NewConsultationEntry } from './NewConsultationEntry'
import { DOSE_REFETCH_MS } from './doseStatus'
import { useOfflineFallback } from '../../shared/offline/useOfflineFallback'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { hasAnswered, needsConnection } from '../../shared/offline/queryView'

const SECTIONS = [
  { id: 'consultas', label: CHILD.consultations },
  { id: 'suplementos', label: CHILD.supplements },
  { id: 'actividades', label: CHILD.activities },
  { id: 'bitacora', label: ILLNESS.title },
  { id: 'documentos', label: DOCS.title },
  { id: 'cartilla', label: CHILD.cartilla },
  { id: 'crecimiento', label: GROWTH.title },
  { id: 'ficha', label: RECORD.title },
]

/**
 * A child's detail (specs/056, design «Detalle y Mi día PediTrack.dc.html», screen A; deviations in
 * `specs/056-rediseno-detalles/referencia/desviaciones.md`). Today first: the common header (avatar, name, age), «Hoy» with every
 * dose of the day markable here, the active treatment and the next appointment, then the index of sections — Consultas,
 * Suplementos, Actividades, Cartilla — and «Lo demás». «Nueva consulta» is the one solid button: pinned at the bottom on the phone,
 * at the header's right on the web; never for a Caregiver or a read-only Tutor. The web has two columns: the sections, and the
 * treatment, appointment and day summary at the right.
 *
 * While it loads (specs/110) there is one skeleton under the header, which gives way from top to bottom (`RevealRegion`).
 */
export function ChildDetailPage() {
  const { childId = '' } = useParams<{ childId: string }>()
  const { isDesktop } = useSidebarSession()
  const accountQuery = useCurrentAccount()
  const children = accountQuery.data?.children ?? []
  const index = children.findIndex((c) => c.id === childId)
  const child = index >= 0 ? children[index] : undefined
  // Specs/032: what the session can do with THIS child — the plan is its family's, and a Caregiver can't add.
  const access = useChildAccess(accountQuery.data, childId)

  const today = useLocalDay()
  const { getToken } = useAuth()
  // specs/067: another day without a signal, the newest «Hoy» the phone has.
  useOfflineFallback(['overview', childId, today.from.toISOString()], 2)
  const overviewQuery = useShownQuery(useQuery({
    queryKey: ['overview', childId, today.from.toISOString()],
    queryFn: async () => fetchChildOverview(childId, today.from, today.to, await getToken()),
    enabled: !!childId,
    retry: false,
    refetchInterval: DOSE_REFETCH_MS,
  }))
  const query = useQuery({
    queryKey: ['consultations', childId],
    queryFn: async () => fetchConsultations(childId, await getToken()),
    enabled: !!childId,
    retry: false,
  })

  if (query.isError && query.error instanceof ConsultationApiError && query.error.kind === 'child_not_found') {
    return (
      <AppShell activeChildId={childId}>
        <main className="flex min-h-screen items-center justify-center bg-canvas px-5 py-10">
          <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
            <p className="text-lg font-bold tracking-tight text-ink">{CHILD.notFound}</p>
            <Link to="/home" className="mt-6 inline-flex min-h-11 items-center rounded-2xl border-2 border-action px-5 text-base font-extrabold text-action hover:bg-hint">
              {CHILD.backHome}
            </Link>
          </div>
        </main>
      </AppShell>
    )
  }

  // specs/067: a child this phone never opened, without a connection.
  if (needsConnection(overviewQuery) && needsConnection(query)) return <OfflineMissing />

  const variant = isDesktop ? 'desktop' : 'phone'
  const childName = child?.firstName ?? 'tu hijo'
  const treatment = overviewQuery.data?.activeTreatment ?? null
  // specs/030: on the free plan a treatment still running means the next consultation has to wait, so the pop-up opens right away.
  const blocked = access.isFree && treatment !== null
  const consultations = query.data ?? []
  const listStatus = query.data !== undefined ? 'ready' : query.isError || needsConnection(query) ? 'error' : 'loading'

  const avatar = child && (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-black ${index % 2 ? 'bg-confirmed text-white' : 'bg-action text-on-action'} ${isDesktop ? 'h-[60px] w-[60px] text-[24px]' : 'h-[52px] w-[52px] text-[21px]'}`}
    >
      {child.firstName.charAt(0)}
    </span>
  )
  const newConsultation = access.canAdd && (
    <NewConsultationEntry
      to={`/children/${childId}/consultations/new`}
      blocked={blocked}
      className={`min-h-[52px] cursor-pointer rounded-2xl bg-confirmed text-[17px] font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 ${isDesktop ? 'inline-flex shrink-0 items-center justify-center px-7' : 'flex w-full items-center justify-center'}`}
    >
      {CHILD.newConsultation}
    </NewConsultationEntry>
  )
  const header = (
    <PageHeader
      variant={variant}
      back={{ label: CHILD.backHome, to: '/home' }}
      avatar={avatar}
      title={child?.firstName}
      subtitle={child ? childSubtitle(child.birthDate) : undefined}
      actions={isDesktop ? newConsultation || undefined : undefined}
      // specs/110: loading, the header takes its final height; the region below announces that the page loads.
      avatarSpace
      actionSpace
      announce={false}
      readOnly={access.readOnly}
      // The child comes from the account: if it can't be read (or the session has no such child), say so instead of a skeleton.
      state={child ? 'ready' : accountQuery.isPending ? 'loading' : 'error'}
      errorWhat="los datos de este hijo"
      onRetry={() => void accountQuery.refetch()}
    />
  )
  const corrected = child?.correctedAt && child.correctedBy ? { at: child.correctedAt, by: child.correctedBy } : null

  // specs/110 (contracts/revelado.md): what goes in each part of the page; their order and shapes are `childDetailSlots`. A part
  // with its own query reports by itself; `settled` is for what the page already knows.
  const accountAnswered = hasAnswered(accountQuery)
  const slots = childDetailSlots(variant, {
    cuenta: { content: null, settled: accountAnswered },
    hoy: { content: <ChildTodayCard childId={childId} childName={childName} variant={variant} canManage={access.canAdd} /> },
    'en-caso-de': { content: <AsNeededBlock subject={{ kind: 'child', childId }} variant={variant} /> },
    unidos: { content: <MergedLine merges={child?.merges} />, settled: accountAnswered },
    tratamiento: { content: treatment && <TreatmentCard treatment={treatment} variant={variant} />, settled: hasAnswered(overviewQuery) },
    cita: { content: <NextAppointmentCompact childId={childId} variant={variant} /> },
    resumen: { content: <DaySummaryCard childId={childId} /> },
    indice: { content: <SectionIndex sections={SECTIONS} variant={variant} />, settled: true },
    consultas: {
      content: (
        <ConsultationsSection
          consultations={consultations}
          status={listStatus}
          childId={childId}
          child={child}
          free={access.isFree}
          variant={variant}
          onRetry={() => void query.refetch()}
        />
      ),
      settled: hasAnswered(query),
    },
    suplementos: { content: <RegistroCompacto kind="supplement" childId={childId} sectionId="suplementos" variant={variant} /> },
    actividades: { content: <RegistroCompacto kind="activity" childId={childId} sectionId="actividades" variant={variant} /> },
    bitacora: { content: <IllnessLogSection subject={{ kind: 'child', childId }} canWrite variant={variant} /> },
    documentos: { content: <DocumentsSection childId={childId} variant={variant} /> },
    cartilla: { content: <CartillaSection childId={childId} canAdd={access.canAdd} variant={variant} /> },
    crecimiento: { content: <GrowthSection childId={childId} variant={variant} /> },
    ficha: { content: <ChildRecordSection childId={childId} variant={variant} /> },
    mas: {
      content: (
        <MoreRows childId={childId} childName={childName} canAdd={access.canAdd} canLink={access.canManageLinks} free={access.isFree} variant={variant} corrected={corrected} />
      ),
    },
  })

  return (
    <AppShell activeChildId={childId}>
      <ChildDetailFrame
        childId={childId}
        variant={variant}
        header={header}
        slots={slots}
        footer={newConsultation ? <StickyActionBar variant="phone">{newConsultation}</StickyActionBar> : <div className="h-6" />}
      />
    </AppShell>
  )
}
