import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useLogout } from '../auth/useLogout'
import { MeApiError } from '../auth/api'
import { ChildrenSection, ReadOnlyNote } from './ChildrenSection'
import { AddChildDialogs } from './AddChildDialogs'
import { addChildTarget, atFreePlanLimit } from './plan'
import { AppShell } from './AppShell'
import { useSidebarSession } from './useSidebarSession'
import { Logo } from '../../shared/ui/Logo'
import { WelcomeDisclaimer } from './WelcomeDisclaimer'
import { UpdatedNotice } from '../legal/UpdatedNotice'
import { FamilyDeletionNotice } from '../account/FamilyDeletionNotice'
import { readPendingInvitation } from '../family/pendingInvitation'
import { Greeting } from './Greeting'
import { TuDia } from './TuDia'
import { HomeSkeleton } from './HomeSkeleton'
import { AccountMenu } from './AccountMenu'
import { MoreLinks } from './MoreLinks'
import { useReminders } from '../reminders/useReminders'
import { ClosedNotice, FirstUseGuide } from '../firstUse/FirstUseGuide'
import { useFirstUseGuide, type FirstUseGuideApi } from '../firstUse/useFirstUseGuide'
import type { Account } from './types'
import { CabinetEntry } from '../medicineCabinet/CabinetEntry'
import { SharedProfilesLinks } from '../profile/SharedProfilesLinks'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { needsConnection, showsLoadError } from '../../shared/offline/queryView'

/**
 * The parent's home page (spec 055, the design `specs/055-rediseno-inicio/referencia/Inicio PediTrack.dc.html`): the greeting and
 * «Tu día» first, then each child's day (`ChildDayCard`, with «Marcar» for the next dose) and «Lo demás» at the bottom, in two
 * separate designs (phone 390 px, web with the sidebar). Before that, the gap between signing up with Clerk and finishing
 * POST /accounts (FR-006, specs/008: «Falta terminar tu registro»), a load error and the skeletons while the account loads.
 */
/**
 * Holds what the first-use guide and «Lo demás» share (specs/071): one `useReminders` for both, so the row of the reminders says
 * «Activados» as soon as the guide's third step turns them on.
 */
function GuideScope({ account, children }: { account: Account; children: (guide: FirstUseGuideApi) => ReactNode }) {
  const reminders = useReminders(account)
  const guide = useFirstUseGuide(account, reminders)
  return <>{children(guide)}</>
}

export function HomePage() {
  const [showAddChild, setShowAddChild] = useState(false)
  const addChildButton = useRef<HTMLButtonElement>(null)
  const { isDesktop } = useSidebarSession()
  const logout = useLogout()

  const query = useCurrentAccount()
  const navigate = useNavigate()

  // Specs/032: someone who opened an invitation before logging in or signing up is taken back to it, once.
  const signedInWithAccount = query.isSuccess
  useEffect(() => {
    if (signedInWithAccount && readPendingInvitation())
      navigate('/familia/invitacion', { replace: true })
  }, [signedInWithAccount, navigate])

  const accountNotFound =
    query.isError &&
    query.error instanceof MeApiError &&
    query.error.kind === 'not_found_for_session'

  if (accountNotFound) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-band px-5 py-10">
        <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-xl">
          <div className="flex justify-center">
            <Logo size={56} variant="light" />
          </div>
          <h1 className="mt-6 text-3xl font-black tracking-tight text-ink">
            Falta terminar tu registro
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Ya iniciaste sesión, pero todavía no completas los datos de tu cuenta en PediTrack.
          </p>
          <Link
            to="/registro/completar"
            className="mt-7 block cursor-pointer rounded-2xl bg-confirmed px-6 py-4 text-base font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover"
          >
            Terminar registro
          </Link>
          <button
            type="button"
            onClick={logout}
            className="mt-4 cursor-pointer text-sm font-bold text-action hover:underline"
          >
            Cerrar sesión
          </button>
        </div>
      </main>
    )
  }

  if (needsConnection(query)) return <OfflineMissing />

  if (showsLoadError(query)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-band px-5 py-10">
        <div className="w-full max-w-md rounded-3xl bg-surface p-8 text-center shadow-xl">
          <div className="flex justify-center">
            <Logo size={56} variant="light" />
          </div>
          <h1 className="mt-6 text-3xl font-black tracking-tight text-ink">
            No pudimos cargar tu cuenta
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Puede ser un problema de conexión o que tu sesión haya caducado. Tus datos siguen
            guardados.
          </p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-7 block min-h-11 w-full cursor-pointer rounded-2xl bg-confirmed px-6 py-4 text-base font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover"
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={logout}
            className="mt-4 cursor-pointer text-sm font-bold text-action hover:underline"
          >
            Cerrar sesión
          </button>
        </div>
      </main>
    )
  }

  if (query.isPending) {
    // Specs/055 (estado 6): skeletons of the final height, in the same frame as the loaded page.
    return isDesktop ? (
      <AppShell>
        <main className="min-h-screen min-w-0 bg-canvas px-6 py-8 leading-[normal] lg:px-12 lg:pt-11 lg:pb-14">
          <div className="mx-auto max-w-[904px]">
            <HomeSkeleton variant="desktop" />
          </div>
        </main>
      </AppShell>
    ) : (
      <AppShell>
        <main
          className="mx-auto min-h-screen w-full max-w-[430px] bg-canvas px-5 pb-8"
          style={{ paddingTop: 'calc(1.25rem + env(safe-area-inset-top))' }}
        >
          <HomeSkeleton variant="phone" />
        </main>
      </AppShell>
    )
  }

  const account = query.data
  const children = account?.children ?? []
  const atLimit = account ? atFreePlanLimit(account) : false
  // Specs/032: a Caregiver, a child-role member and a Tutor of a lapsed family can't add children.
  const target = account ? addChildTarget(account) : undefined
  const canAddChild = target?.allowed ?? true

  const dialogs = (
    <AddChildDialogs
      account={account}
      open={showAddChild}
      onClose={() => setShowAddChild(false)}
      opener={addChildButton}
    />
  )

  // Specs/055: a Tutor of a family that stopped paying sees the note; marking keeps working.
  const readOnly = children.some((c) => c.readOnly)
  const childrenSection = (variant: 'phone' | 'desktop') =>
    account && (
      <ChildrenSection
        account={account}
        variant={variant}
        canAddChild={canAddChild}
        planNote={atLimit}
        onAddChild={() => setShowAddChild(true)}
        addChildButton={addChildButton}
      />
    )

  if (!account) return null

  if (isDesktop) {
    return (
      <AppShell>
        <main className="min-h-screen min-w-0 bg-canvas px-6 py-8 leading-[normal] lg:px-12 lg:pt-11 lg:pb-14">
          <GuideScope account={account}>
            {(guide) => (
              <div className="mx-auto flex max-w-[904px] flex-col gap-7">
                <WelcomeDisclaimer account={account} />
                {readOnly && <ReadOnlyNote variant="desktop" />}
                <FamilyDeletionNotice account={account} variant="desktop" />
                <Greeting account={account} variant="desktop" />
                <FirstUseGuide guide={guide} variant="desktop" />
                <UpdatedNotice account={account} />
                <TuDia account={account} variant="desktop" />
                {childrenSection('desktop')}
                <CabinetEntry account={account} />
                <SharedProfilesLinks account={account} variant="desktop" />
                <MoreLinks
                  account={account}
                  variant="desktop"
                  reminders={guide.reminders}
                  guideRow={{ show: guide.reopenRow, onOpen: guide.reopen, busy: guide.busy }}
                />
                <ClosedNotice guide={guide} variant="desktop" />
              </div>
            )}
          </GuideScope>
          {dialogs}
        </main>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <main
        className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col gap-5 bg-canvas px-5 pb-8 leading-[normal]"
        style={{ paddingTop: 'calc(1.25rem + env(safe-area-inset-top))' }}
      >
        <GuideScope account={account}>
          {(guide) => (
            <>
              <WelcomeDisclaimer account={account} />
              {readOnly && <ReadOnlyNote variant="phone" />}
              <FamilyDeletionNotice account={account} variant="phone" />
              <Greeting account={account} variant="phone" accountSlot={<AccountMenu account={account} variant="phone" />} />
              <FirstUseGuide guide={guide} variant="phone" />
              <UpdatedNotice account={account} />
              <TuDia account={account} variant="phone" />
              {childrenSection('phone')}
              <CabinetEntry account={account} />
              <SharedProfilesLinks account={account} variant="phone" />
              <MoreLinks
                account={account}
                variant="phone"
                reminders={guide.reminders}
                guideRow={{ show: guide.reopenRow, onOpen: guide.reopen, busy: guide.busy }}
              />
              <ClosedNotice guide={guide} variant="phone" />
            </>
          )}
        </GuideScope>
        {dialogs}
      </main>
    </AppShell>
  )
}
