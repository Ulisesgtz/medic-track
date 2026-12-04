import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { formatDayMonth, formatTime } from '../../shared/date'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { AddToCabinetLink } from '../medicineCabinet/AddToCabinetLink'
import { useEndTreatment } from '../consultations/useEndTreatment'
import type { Medication } from '../consultations/types'
import { AS_NEEDED } from './asNeededText'
import { groupByDay, lastLine } from './logic'
import { RecordGivenDialog } from './RecordGivenDialog'
import type { GivenDose } from './types'

interface AsNeededCardProps {
  consultationId: string
  medication: Medication
  variant: 'phone' | 'desktop'
  /** A «solo registro» consultation: the name, the badge and the indication, nothing registered. */
  recordOnly?: boolean
  /** Who can do everything may say it is no longer used; false for a Caregiver. */
  canManage?: boolean
  cabinet?: { consultDate: string; doctor: string }
}

/** From this many registered doses the list shows only the first ones until «Ver las N tomas». */
const COLLAPSED_AT = 5

const outline =
  'min-h-11 cursor-pointer rounded-[14px] border-2 border-action bg-transparent px-4 text-[14px] font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

/** One registered dose: its hour, who registered it, its note and «Corregir» where the server says the viewer can. */
function GivenRow({ dose, onCorrect }: { dose: GivenDose; onCorrect: (opener: HTMLButtonElement) => void }) {
  const time = formatTime(dose.givenAt)
  return (
    <li className="flex items-start justify-between gap-3 border-t border-hint-edge py-2 first:border-t-0">
      <div className="flex min-w-0 flex-col">
        <span className="text-[15px] font-bold text-ink">
          {time}
          {dose.recordedByName && <span className="font-medium text-muted"> · por {dose.recordedByName}</span>}
        </span>
        {dose.note && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{dose.note}</span>}
      </div>
      {dose.canEdit && (
        <button type="button" aria-label={`${AS_NEEDED.correct} toma de ${time}`} onClick={(e) => onCorrect(e.currentTarget)} className="-my-2 min-h-11 cursor-pointer px-2 text-[14px] font-extrabold text-action underline">
          {AS_NEEDED.correct}
        </button>
      )}
    </li>
  )
}

/** «Ya no se usa»: the neutral, irreversible confirmation and the call that ends the medication (a sentence if it fails). */
function EndUseConfirm({ consultationId, medicationId, opener, onClose }: { consultationId: string; medicationId: string; opener: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const end = useEndTreatment(consultationId, medicationId)
  return (
    <ConfirmDialog
      title={AS_NEEDED.endTitle}
      body={AS_NEEDED.endBody}
      confirmLabel={AS_NEEDED.endConfirm}
      busyLabel={AS_NEEDED.saving}
      tone="ink"
      busy={end.isPending}
      error={error}
      onConfirm={() => {
        setError(null)
        end.mutate(undefined, { onSuccess: onClose, onError: () => setError(AS_NEEDED.endFailed) })
      }}
      onCancel={onClose}
      opener={opener}
    />
  )
}

/** «Tomas registradas (N)» by day, collapsed past five doses until «Ver las N tomas». */
function GivenList({ doses, now, onCorrect }: { doses: GivenDose[]; now: Date; onCorrect: (dose: GivenDose, opener: HTMLButtonElement) => void }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? doses : doses.slice(0, COLLAPSED_AT)
  return (
    <section aria-label={AS_NEEDED.recordedTitle(doses.length)} className="mt-1 flex flex-col gap-1">
      <h4 className="text-[14px] font-extrabold text-ink">{AS_NEEDED.recordedTitle(doses.length)}</h4>
      {groupByDay(shown, now).map((group) => (
        <div key={group.label + group.doses[0].id} role="group" aria-label={group.label}>
          <p className="pt-1 text-[13px] font-bold text-muted">{group.label}</p>
          <ul className="flex flex-col">
            {group.doses.map((dose) => (
              <GivenRow key={dose.id} dose={dose} onCorrect={(from) => onCorrect(dose, from)} />
            ))}
          </ul>
        </div>
      ))}
      {doses.length > COLLAPSED_AT && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="min-h-11 cursor-pointer self-start text-[14px] font-extrabold text-action underline">
          {expanded ? AS_NEEDED.showLess : AS_NEEDED.showAll(doses.length)}
        </button>
      )}
    </section>
  )
}

interface RegisteredProps {
  medication: Medication
  desktop: boolean
  canManage: boolean
  onRecord: (opener: HTMLButtonElement) => void
  onCorrect: (dose: GivenDose, opener: HTMLButtonElement) => void
  onEnd: (opener: HTMLButtonElement) => void
}

/** A button on its own row: at the right on the web. */
function ActionRow({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  return <div className={desktop ? 'flex justify-end' : ''}>{children}</div>
}

/** «Registrar toma» and, for who can manage, «Ya no se usa»: only while the medication is in use. */
function InUseActions({ desktop, canManage, onRecord, onEnd }: { desktop: boolean; canManage: boolean; onRecord: RegisteredProps['onRecord']; onEnd: RegisteredProps['onEnd'] }) {
  return (
    <>
      <ActionRow desktop={desktop}>
        <button type="button" onClick={(e) => onRecord(e.currentTarget)} className={outline}>
          {AS_NEEDED.record}
        </button>
      </ActionRow>
      {canManage && (
        <ActionRow desktop={desktop}>
          <button type="button" onClick={(e) => onEnd(e.currentTarget)} className="min-h-11 cursor-pointer px-1 text-[14px] font-extrabold text-action underline">
            {AS_NEEDED.endUse}
          </button>
        </ActionRow>
      )}
    </>
  )
}

/** What was registered («Última: …» or «Ya no se usa desde…»), the actions while in use and the list by day. */
function Registered({ medication, desktop, canManage, onRecord, onCorrect, onEnd }: RegisteredProps) {
  const info = medication.asNeeded
  const doses = info?.doses ?? []
  const ended = medication.endedAt
  const now = new Date()
  return (
    <>
      <p className="text-[14px] text-muted">{ended ? AS_NEEDED.endedLine(formatDayMonth(ended), info?.count ?? 0) : lastLine(info, now)}</p>
      {!ended && <InUseActions desktop={desktop} canManage={canManage} onRecord={onRecord} onEnd={onEnd} />}
      {doses.length > 0 && <GivenList doses={doses} now={now} onCorrect={onCorrect} />}
    </>
  )
}

/**
 * An «en caso de» medication (specs/095): its name with the badge, the indication as the parent wrote it, what was registered
 * («Última: …», «Tomas registradas (N)» by day) and «Registrar toma». It never says when the next one could be (Principio I).
 * «Registrar toma» is not offered once it is no longer used, nor in a «solo registro» consultation.
 */
export function AsNeededCard({ consultationId, medication, variant, recordOnly = false, canManage = true, cabinet }: AsNeededCardProps) {
  const desktop = variant === 'desktop'
  const info = medication.asNeeded
  const [dialog, setDialog] = useState<{ editing?: GivenDose } | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [ending, setEnding] = useState(false)
  const open = (editing?: GivenDose, from?: HTMLElement | null) => {
    opener.current = from ?? null
    setDialog({ editing })
  }
  return (
    <article
      data-medication-card
      aria-label={medication.name}
      className={`flex min-w-0 flex-col gap-2 rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)] ${desktop ? 'px-[22px] py-5' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className={`font-extrabold text-ink [overflow-wrap:anywhere] ${desktop ? 'text-[18px]' : 'text-[17px]'}`}>{medication.name}</h3>
        <span className="rounded-full border border-hint-edge px-2.5 py-0.5 text-[13px] font-bold text-body">{AS_NEEDED.badge}</span>
        {cabinet && <AddToCabinetLink from={{ consultationId, name: medication.name, ...cabinet }} />}
      </div>
      <p className="text-[15px] text-body [overflow-wrap:anywhere]">{medication.indication}</p>

      {!recordOnly && (
        <Registered
          medication={medication}
          desktop={desktop}
          canManage={canManage}
          onRecord={(from) => open(undefined, from)}
          onCorrect={open}
          onEnd={(from) => {
            opener.current = from
            setEnding(true)
          }}
        />
      )}

      {ending && <EndUseConfirm consultationId={consultationId} medicationId={medication.id} opener={opener} onClose={() => setEnding(false)} />}
      {dialog && <RecordGivenDialog consultationId={consultationId} medicationId={medication.id} editing={dialog.editing} info={info} onClose={() => setDialog(null)} opener={opener} />}
    </article>
  )
}
