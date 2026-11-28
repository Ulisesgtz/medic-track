import { Link } from 'react-router-dom'
import { SymptomChips } from '../consultations/SymptomChips'
import { dayMonth, entryDay, entryTime } from './groupByDay'
import { ILLNESS, authorLine, consultationLine, correctedLine, siteName, temperatureText } from './illnessLogText'
import type { IllnessEntry } from './types'

interface EntryRowProps {
  entry: IllnessEntry
  /** Where «Corregir» goes; shown only when the entry can be edited. */
  editTo?: string
  /** Where the linked consultation is. */
  consultationTo?: (consultationId: string) => string
  /** The compact row of the child's detail: the day goes with the hour and the meta is left out. */
  compact?: boolean
}

/**
 * One annotation: the hour, the temperature and where it was taken, the symptoms, the note and who wrote it down (specs/082).
 * It only shows what the family wrote: no color, no icon and no word that qualifies it (Principio I).
 */
export function EntryRow({ entry, editTo, consultationTo, compact = false }: EntryRowProps) {
  const when = compact ? `${dayMonth(entryDay(entry))} · ${entryTime(entry)}` : entryTime(entry)
  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-surface px-4 py-3.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <Headline entry={entry} when={when} />
      <SymptomChips symptoms={entry.symptoms.map((s) => ({ ...s, category: '' }))} />
      {entry.note && <p className="text-[15px] leading-normal break-words whitespace-pre-line text-ink">{entry.note}</p>}
      {!compact && (
        <>
          <Meta entry={entry} />
          {entry.consultation && <LinkedConsultation consultation={entry.consultation} to={consultationTo} />}
          {entry.canEdit && editTo && (
            <Link to={editTo} aria-label={`Corregir la anotación de ${entryTime(entry)}`} className="min-h-11 self-start py-2.5 text-[14px] font-extrabold text-action hover:underline">
              {ILLNESS.editLink}
            </Link>
          )}
        </>
      )}
    </li>
  )
}

/** The hour, the temperature and where it was taken. */
function Headline({ entry, when }: { entry: IllnessEntry; when: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[15px] text-ink">
      <span className="font-extrabold tabular-nums">{when}</span>
      {entry.temperature !== null && <span className="font-extrabold">{temperatureText(entry.temperature)}</span>}
      {entry.measureSite && <span className="font-semibold text-body">{siteName(entry.measureSite)}</span>}
    </p>
  )
}

/** Who wrote it down and, if it was corrected, who and when. */
function Meta({ entry }: { entry: IllnessEntry }) {
  const author = authorLine(entry.createdByName)
  return (
    <p className="flex flex-wrap gap-x-2 text-[13px] text-body">
      {author && <span>{author}</span>}
      {entry.correctedAt && <span>{correctedLine(entry.correctedAt, entry.utcOffsetMinutes, entry.correctedByName)}</span>}
    </p>
  )
}

function LinkedConsultation({ consultation, to }: { consultation: NonNullable<IllnessEntry['consultation']>; to?: (id: string) => string }) {
  if (!to) return <p className="text-[13px] text-body">{consultationLine(consultation)}</p>
  return (
    <Link to={to(consultation.id)} className="min-h-11 self-start py-2.5 text-[14px] font-extrabold text-action hover:underline">
      {consultationLine(consultation)}
    </Link>
  )
}
