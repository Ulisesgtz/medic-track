import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useCurrentAccount } from '../../auth/useCurrentAccount'
import { useChildAccess } from '../../family/useChildAccess'
import { useSidebarSession } from '../../home/useSidebarSession'
import { PlanAvisoCompacto } from '../../plans/PlanAvisoCompacto'
import { RoutinePageFrame } from '../../supplements/RoutineFormPage'
import { DL } from '../doctorLinkText'
import type { CreatedDoctorLink } from '../types'
import { CreateLinkForm } from './CreateLinkForm'
import { LinkCreated } from './LinkCreated'

const card = 'flex flex-col gap-4 rounded-[22px] bg-surface px-[22px] py-5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]'

/** The phone's bottom sheet: the form or the link just made, over a dimmed page. */
function Sheet({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-ink/40" role="dialog" aria-modal="true" aria-label={DL.form.title}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-[22px] bg-surface px-5 pt-5 pb-8">{children}</div>
    </div>
  )
}

/** What makes a link: the form, or the link just made (shown once). Phone: in a sheet behind a button; web: a panel always there. */
function MakeALink({ childId, desktop }: { childId: string; desktop: boolean }) {
  const [open, setOpen] = useState(false)
  const [created, setCreated] = useState<CreatedDoctorLink | null>(null)
  const done = () => {
    setCreated(null)
    setOpen(false)
  }
  const form = created ? <LinkCreated token={created.token} onDone={done} /> : <CreateLinkForm childId={childId} onCreated={setCreated} onCancel={desktop ? undefined : () => setOpen(false)} />
  if (desktop) return <div className={`${card} max-w-[480px]`}>{form}</div>
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2"
      >
        {DL.create}
      </button>
      {(open || created) && <Sheet>{form}</Sheet>}
    </>
  )
}

/**
 * `/children/:childId/liga-medico` (specs/105, contracts/ui.md §2–4): who has full access makes a read-only link for the doctor.
 * On the free plan the plan notice stands where the button would be; who can only see (a Caregiver) gets no form. The list of
 * links (the left column of the web) arrives with the next story.
 */
export function DoctorLinksPage() {
  const { childId = '' } = useParams<{ childId: string }>()
  const { isDesktop: desktop } = useSidebarSession()
  const accountQuery = useCurrentAccount()
  const account = accountQuery.data
  const access = useChildAccess(account, childId)
  const child = account?.children.find((c) => c.id === childId)

  let body: ReactNode = null
  if (access.canAdd) body = access.isFree ? <PlanAvisoCompacto title={DL.planTitle} text={DL.planText} /> : <MakeALink childId={childId} desktop={desktop} />

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={childId}
      backLabel={`← ${child?.firstName ?? 'Atrás'}`}
      backTo={`/children/${childId}`}
      eyebrow={child ? `${child.firstName} ${child.lastName}` : undefined}
      title={DL.title}
      subtitle={DL.intro}
      maxWidth="max-w-[904px]"
      state={accountQuery.isError ? 'error' : accountQuery.isPending ? 'loading' : undefined}
      errorWhat={DL.loadFailed}
      onRetry={() => void accountQuery.refetch()}
    >
      {body}
    </RoutinePageFrame>
  )
}
