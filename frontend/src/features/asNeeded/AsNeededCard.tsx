import { AddToCabinetLink } from '../medicineCabinet/AddToCabinetLink'
import type { Medication } from '../consultations/types'
import { AS_NEEDED } from './asNeededText'
import { lastLine } from './logic'

interface AsNeededCardProps {
  consultationId: string
  medication: Medication
  variant: 'phone' | 'desktop'
  /** A «solo registro» consultation: the name, the badge and the indication, nothing registered. */
  recordOnly?: boolean
  cabinet?: { consultDate: string; doctor: string }
}

/**
 * An «en caso de» medication (specs/095): its name with the badge, the indication as the parent wrote it and what was
 * registered (how many times and the last one). It never says when the next one could be (Principio I).
 */
export function AsNeededCard({ consultationId, medication, variant, recordOnly = false, cabinet }: AsNeededCardProps) {
  const desktop = variant === 'desktop'
  const info = medication.asNeeded
  const count = info?.count ?? 0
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
        <p className="text-[14px] text-muted">
          {lastLine(info, new Date())}
          {count > 0 && ` · ${AS_NEEDED.recordedTitle(count)}`}
        </p>
      )}
    </article>
  )
}
