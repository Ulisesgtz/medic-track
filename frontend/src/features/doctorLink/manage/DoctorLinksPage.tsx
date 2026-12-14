import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useParams } from 'react-router-dom'
import { useCurrentAccount } from '../../auth/useCurrentAccount'
import { useBodyScrollLock } from '../../../shared/ui/useBodyScrollLock'
import { useDialogKeyboard } from '../../../shared/ui/useDialogKeyboard'
import { useChildAccess } from '../../family/useChildAccess'
import { useSidebarSession } from '../../home/useSidebarSession'
import { PlanAvisoCompacto } from '../../plans/PlanAvisoCompacto'
import { RoutinePageFrame } from '../../supplements/RoutineFormPage'
import { DL } from '../doctorLinkText'
import { EMPTY_DRAFT, type CreatedDoctorLink, type LinkDraft } from '../types'
import { CreateLinkForm } from './CreateLinkForm'
import { LinkCreated } from './LinkCreated'
import { LinkList } from './LinkList'

const card = 'flex flex-col gap-4 rounded-[22px] bg-surface px-[22px] py-5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]'

/** What the page keeps above the frame, so crossing 900 px (which swaps the phone and web designs) loses neither the link just made nor the draft. */
interface Maker {
  created: CreatedDoctorLink | null
  setCreated: (c: CreatedDoctorLink | null) => void
  draft: LinkDraft
  setDraft: (d: LinkDraft) => void
  open: boolean
  setOpen: (o: boolean) => void
}

/**
 * The phone's bottom sheet, a real dialog: rendered into <body>, focus starts on its first control, Tab stays inside, Escape closes it
 * (never while the request runs, nor on the link just made, which is shown once) and focus goes back to the button that opened it.
 */
function Sheet({ children, onClose, busy, opener }: { children: ReactNode; onClose: () => void; busy: boolean; opener: RefObject<HTMLElement | null> }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const firstRef = useRef<HTMLElement | null>(null)
  useBodyScrollLock()
  useEffect(() => {
    firstRef.current = dialogRef.current?.querySelector<HTMLElement>('input, button:not([disabled])') ?? dialogRef.current
  }, [])
  useDialogKeyboard(dialogRef, firstRef, opener, busy, onClose)
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end bg-band/40">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={DL.form.title} tabIndex={-1} className="max-h-[90vh] w-full overflow-y-auto rounded-t-[22px] bg-surface px-5 pt-5 pb-8">
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** What makes a link: the form, or the link just made (shown once). Phone: in a sheet behind a button; web: a panel always there. */
function MakeALink({ childId, desktop, maker }: { childId: string; desktop: boolean; maker: Maker }) {
  const { created, setCreated, draft, setDraft, open, setOpen } = maker
  const [busy, setBusy] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  // Stable: the dialog's keyboard effect starts again when it changes, and would pull focus back to the first control while typing.
  const close = useCallback(() => setOpen(false), [setOpen])
  const done = () => {
    setCreated(null)
    setOpen(false)
  }
  const form = created ? (
    <LinkCreated token={created.token} onDone={done} />
  ) : (
    <CreateLinkForm childId={childId} onCreated={setCreated} onCancel={desktop ? undefined : close} draft={draft} onDraft={setDraft} onPendingChange={setBusy} />
  )
  if (desktop) return <div className={card}>{form}</div>
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2"
      >
        {DL.create}
      </button>
      {(open || created) && (
        <Sheet onClose={close} busy={busy || created !== null} opener={opener}>
          {form}
        </Sheet>
      )}
    </>
  )
}

/**
 * Only who has full access sees the list and can cut (the server enforces it). On the free plan the notice stands where the button
 * would be: the list and «Cortar liga» stay, for the plan only decides who MAKES a link. Web: list left, form right; phone: stacked.
 */
function ManageBody({ childId, desktop, free, maker }: { childId: string; desktop: boolean; free: boolean; maker: Maker }) {
  const list = <LinkList childId={childId} justCreated={maker.created !== null} />
  const make = free ? <PlanAvisoCompacto title={DL.planTitle} text={DL.planText} /> : <MakeALink childId={childId} desktop={desktop} maker={maker} />
  if (!desktop) {
    return (
      <>
        {make}
        {list}
      </>
    )
  }
  return (
    <div className="grid grid-cols-[1fr_380px] items-start gap-6">
      <div>{list}</div>
      <div>{make}</div>
    </div>
  )
}

/**
 * `/children/:childId/liga-medico` (specs/105, contracts/ui.md §2–4): who has full access makes a read-only link for the doctor.
 * On the free plan the plan notice stands where the button would be; who can only see (a Caregiver) gets no form. The list of
 * links is the left column on the web and sits under the button on the phone.
 */
export function DoctorLinksPage() {
  const { childId = '' } = useParams<{ childId: string }>()
  const { isDesktop: desktop } = useSidebarSession()
  const accountQuery = useCurrentAccount()
  const account = accountQuery.data
  const access = useChildAccess(account, childId)
  const child = account?.children.find((c) => c.id === childId)
  const [created, setCreated] = useState<CreatedDoctorLink | null>(null)
  const [draft, setDraft] = useState<LinkDraft>(EMPTY_DRAFT)
  const [open, setOpen] = useState(false)
  const maker: Maker = { created, setCreated, draft, setDraft, open, setOpen }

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
      {account && access.canManageLinks && <ManageBody childId={childId} desktop={desktop} free={access.isFree} maker={maker} />}
    </RoutinePageFrame>
  )
}
