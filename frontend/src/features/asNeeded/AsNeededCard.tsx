import { useRef, useState } from 'react'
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

/**
 * An «en caso de» medication (specs/095): its name with the badge, the indication as the parent wrote it, what was registered
 * («Última: …», «Tomas registradas (N)» by day) and «Registrar toma». It never says when the next one could be (Principio I).
 * «Registrar toma» is not offered once it is no longer used, nor in a «solo registro» consultation.
 */
export function AsNeededCard({ consultationId, medication, variant, recordOnly = false, canManage = true, cabinet }: AsNeededCardProps) {
  const desktop = variant === 'desktop'
  const info = medication.asNeeded
  const doses = info?.doses ?? []
  const [expanded, setExpanded] = useState(false)
  const [dialog, setDialog] = useState<{ editing?: GivenDose } | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [ending, setEnding] = useState(false)
  const [endError, setEndError] = useState<string | null>(null)
  const end = useEndTreatment(consultationId, medication.id)
  const open = (editing?: GivenDose, from?: HTMLElement | null) => {
    opener.current = from ?? null
    setDialog({ editing })
  }
  const shown = expanded ? doses : doses.slice(0, COLLAPSED_AT)
  const ended = medication.endedAt
  const now = new Date()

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
        <>
          <p className="text-[14px] text-muted">{ended ? AS_NEEDED.endedLine(formatDayMonth(ended), info?.count ?? 0) : lastLine(info, now)}</p>
          {!ended && (
            <div className={desktop ? 'flex justify-end' : ''}>
              <button type="button" onClick={(e) => open(undefined, e.currentTarget)} className={outline}>
                {AS_NEEDED.record}
              </button>
            </div>
          )}

          {!ended && canManage && (
            <div className={desktop ? 'flex justify-end' : ''}>
              <button type="button" onClick={(e) => { opener.current = e.currentTarget; setEnding(true) }} className="min-h-11 cursor-pointer px-1 text-[14px] font-extrabold text-action underline">
                {AS_NEEDED.endUse}
              </button>
            </div>
          )}

          {doses.length > 0 && (
            <section aria-label={AS_NEEDED.recordedTitle(doses.length)} className="mt-1 flex flex-col gap-1">
              <h4 className="text-[14px] font-extrabold text-ink">{AS_NEEDED.recordedTitle(doses.length)}</h4>
              {groupByDay(shown, now).map((group) => (
                <div key={group.label + group.doses[0].id} role="group" aria-label={group.label}>
                  <p className="pt-1 text-[13px] font-bold text-muted">{group.label}</p>
                  <ul className="flex flex-col">
                    {group.doses.map((dose) => (
                      <GivenRow key={dose.id} dose={dose} onCorrect={(from) => open(dose, from)} />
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
          )}
        </>
      )}

      {ending && (
        <ConfirmDialog
          title={AS_NEEDED.endTitle}
          body={AS_NEEDED.endBody}
          confirmLabel={AS_NEEDED.endConfirm}
          busyLabel={AS_NEEDED.saving}
          tone="ink"
          busy={end.isPending}
          error={endError}
          onConfirm={() => {
            setEndError(null)
            end.mutate(undefined, { onSuccess: () => setEnding(false), onError: () => setEndError(AS_NEEDED.endFailed) })
          }}
          onCancel={() => { setEnding(false); setEndError(null) }}
          opener={opener}
        />
      )}
      {dialog && <RecordGivenDialog consultationId={consultationId} medicationId={medication.id} editing={dialog.editing} info={info} onClose={() => setDialog(null)} opener={opener} />}
    </article>
  )
}
