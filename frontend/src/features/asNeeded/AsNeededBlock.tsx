import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { type SubjectRef } from '../../shared/subject'
import { hasAnswered } from '../../shared/offline/queryView'
import { useReportSettled } from '../../shared/ui/skeleton/useReportSettled'
import { AS_NEEDED } from './asNeededText'
import { useAsNeeded } from './hooks'
import { lastLine } from './logic'
import { RecordGivenDialog } from './RecordGivenDialog'

interface AsNeededBlockProps {
  /** Whose medications: a child's or a person's own. */
  subject: SubjectRef
  variant: 'phone' | 'desktop'
}

const outline =
  'min-h-11 cursor-pointer rounded-[14px] border-2 border-action bg-transparent px-4 text-[14px] font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

/**
 * «En caso de» (specs/095, US3): the as-needed medications in use of a child or a person, so a dose can be registered without
 * looking for its consultation (what is wanted at night). Each row: name, indication as it was written, «Última: …», «Registrar
 * toma» and «Ver consulta». It says what was registered and never when the next one could be (Principio I). With nothing to
 * list — or while it loads or fails — the block is not drawn.
 */
export function AsNeededBlock({ subject, variant }: AsNeededBlockProps) {
  const query = useAsNeeded(subject)
  useReportSettled(hasAnswered(query))
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const items = query.data ?? []
  // The dialog follows the current list: if its medication is gone (ended elsewhere) it closes, and it shows the fresh numbers.
  const recording = items.find((it) => it.medicationId === recordingId) ?? null
  if (items.length === 0) return null
  const desktop = variant === 'desktop'
  const now = new Date()

  return (
    <section aria-label={AS_NEEDED.blockTitle} className="flex min-w-0 flex-col gap-3">
      <h2 className={`font-black tracking-[-0.01em] text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{AS_NEEDED.blockTitle}</h2>
      <ul className="flex flex-col gap-3">
        {items.map((it) => (
          <li key={it.medicationId} className={`flex min-w-0 flex-col gap-2 rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)] ${desktop ? 'px-[22px] py-5' : 'p-4'}`}>
            <h3 className="text-[17px] font-extrabold text-ink [overflow-wrap:anywhere]">{it.name}</h3>
            <p className="text-[15px] text-body [overflow-wrap:anywhere]">{it.indication}</p>
            <p className="text-[14px] text-muted">{lastLine(it, now)}</p>
            <div className={`flex gap-3 ${desktop ? 'items-center justify-end' : 'flex-wrap items-center'}`}>
              <Link to={`/consultations/${it.consultationId}`} aria-label={`${AS_NEEDED.seeConsultation} de ${it.name}`} className="min-h-11 content-center text-[14px] font-extrabold text-action underline">
                {AS_NEEDED.seeConsultation}
              </Link>
              <button
                type="button"
                aria-label={`${AS_NEEDED.record}: ${it.name}`}
                onClick={(e) => {
                  opener.current = e.currentTarget
                  setRecordingId(it.medicationId)
                }}
                className={outline}
              >
                {AS_NEEDED.record}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {recording && (
        <RecordGivenDialog
          consultationId={recording.consultationId}
          medicationId={recording.medicationId}
          info={{ count: recording.count, last: recording.last, doses: recording.last ? [recording.last] : [] }}
          onClose={() => setRecordingId(null)}
          opener={opener}
        />
      )}
    </section>
  )
}
