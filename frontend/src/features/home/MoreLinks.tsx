import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLogout } from '../auth/useLogout'
import { ROLE_LABEL } from '../family/roles'
import { useFamily } from '../family/useFamily'
import { DoctorsEntry } from '../doctors/DoctorsEntry'
import { showsDoctors } from '../doctors/doctorsAccess'
import { RemindersCardView } from '../reminders/RemindersCard'
import { useReminders } from '../reminders/useReminders'
import { FIRST_USE } from '../firstUse/firstUseText'
import { HOME, caregiverOf, familyMembers, familyOf, planLabel } from './homeText'
import type { Account } from './types'

type Variant = 'phone' | 'desktop'

// The web strip has one column per row (Tailwind needs the class names written out).
const DESKTOP_COLUMNS: Record<number, string> = { 5: 'grid-cols-5', 6: 'grid-cols-6', 7: 'grid-cols-7' }

interface GuideRow {
  /** The row «Primeros pasos · Ver guía» (specs/071): only while the guide is closed and not complete on this device. */
  show: boolean
  onOpen: () => void
  busy: boolean
}

/**
 * «Lo demás» at the bottom of the home (specs/055, US3): Familia, Planes, Recordatorios and Cerrar sesión, with their value, with
 * less weight than the day — rows of 52 px on the phone, a strip of four on the web. «Recordatorios» opens the reminders card
 * right under it (there is no page for them: activating asks the browser for permission from that card). A Caregiver has no
 * «Planes»: the family's plan is somebody else's. The caller holds `useReminders` (the first-use guide, specs/071, shares it) and may
 * add the guide's own row on top.
 */
export function MoreLinks({
  account,
  variant,
  reminders,
  guideRow,
}: {
  account: Account
  variant: Variant
  reminders: ReturnType<typeof useReminders>
  guideRow?: GuideRow
}) {
  const desktop = variant === 'desktop'
  const logout = useLogout()
  const family = useFamily().data
  const [remindersOpen, setRemindersOpen] = useState(false)
  const panelId = useId()

  const caregiver = account.family?.role === 'caregiver'
  // Nothing is said until it is known: no «Solo tú» before the family answers, no «Desactivados» while the reminders load.
  const members = family && Array.isArray(family.members) ? family.members.length + 1 : null
  const familyValue = account.family
    ? caregiverOf(familyOf(account.family.ownerName), ROLE_LABEL[account.family.role])
    : members !== null
      ? familyMembers(members)
      : ''
  const remindersValue =
    reminders.state === 'on'
      ? HOME.remindersOn
      : reminders.state === 'off'
        ? HOME.remindersOff
        : reminders.state === 'loading'
          ? ''
          : HOME.remindersUnavailable

  const row = desktop
    ? 'flex min-h-16 cursor-pointer flex-col justify-center gap-0.5 px-4 py-2.5 text-left hover:bg-hint'
    : 'flex min-h-[52px] cursor-pointer items-center justify-between gap-3 border-b border-hint-edge text-left'
  const title = (color: string) => `text-[15px] font-bold ${color}`
  const value = `text-body ${desktop ? 'text-[13px]' : 'text-[14px]'}`

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={HOME.more}
        className={
          desktop
            ? `grid border-y border-hint-edge ${DESKTOP_COLUMNS[5 + (guideRow?.show ? 1 : 0) + (showsDoctors(account) ? 1 : 0)]}`
            : 'mt-2 flex flex-col border-t border-hint-edge'
        }
      >
        {guideRow?.show && (
          <button type="button" onClick={guideRow.onOpen} disabled={guideRow.busy} className={row}>
            <span className={title('text-action')}>{FIRST_USE.reopenRow}</span>
            <span className={value}>{FIRST_USE.reopenValue}</span>
          </button>
        )}
        <Link to="/familia" className={row}>
          <span className={title('text-ink')}>{HOME.family}</span>
          <span className={value}>{familyValue}</span>
        </Link>
        <DoctorsEntry account={account} className={row} titleClass={title('text-ink')} valueClass={value} />
        {!caregiver && (
          <Link to="/planes" className={row}>
            <span className={title('text-ink')}>{HOME.plans}</span>
            <span className={value}>{planLabel(account)}</span>
          </Link>
        )}
        <button
          type="button"
          aria-expanded={remindersOpen}
          aria-controls={panelId}
          onClick={() => setRemindersOpen((v) => !v)}
          className={row}
        >
          <span className={title('text-ink')}>{HOME.reminders}</span>
          <span className={value}>{remindersValue}</span>
        </button>
        <Link to="/cuenta" className={row}>
          <span className={title('text-ink')}>{HOME.account}</span>
          <span className={value}>{HOME.accountValue}</span>
        </Link>
        <button type="button" onClick={logout} className={row}>
          <span className={title('text-action')}>{HOME.logout}</span>
          {desktop && <span className={value} />}
        </button>
      </nav>
      <div id={panelId} hidden={!remindersOpen}>
        {remindersOpen && <RemindersCardView account={account} reminders={reminders} />}
      </div>
    </div>
  )
}
