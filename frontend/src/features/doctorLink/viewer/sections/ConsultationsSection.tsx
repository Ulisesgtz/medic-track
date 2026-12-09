import { formatDateShort } from '../../../../shared/date'
import { DL } from '../../doctorLinkText'
import type { DoctorConsultation, DoctorMedication } from '../../types'
import { SectionFrame } from './SectionFrame'

const T = DL.viewer
const C = T.consultation

function medicationLine(m: DoctorMedication): string {
  const parts = [m.name]
  if (m.indication) parts.push(m.indication)
  if (m.kind === 'scheduled' && m.frequencyHours > 0) parts.push(`${C.every(m.frequencyHours)}, ${C.days(m.durationDays)}`)
  return parts.join(' · ')
}

/** Consultas: one card per visit, the most recent first, with what was written and the medications as prescribed. No doses taken. */
export function ConsultationsSection({ consultations }: { consultations: DoctorConsultation[] }) {
  return (
    <SectionFrame id="doctor-consultations" title={T.sectionTitles.consultations} empty={consultations.length === 0}>
      <ul className="flex flex-col gap-3">
        {consultations.map((c, i) => (
          <li key={i} className="flex flex-col gap-1.5 rounded-[18px] border border-hint-edge bg-surface px-4 py-3.5 break-inside-avoid">
            <p className="text-[15px] font-extrabold text-ink">
              {formatDateShort(c.date)} · {C.doctor(c.doctorName)}
              {c.recordOnly && ` · ${C.recordOnly}`}
            </p>
            {c.symptoms.length > 0 && (
              <p className="text-[15px] text-body">
                <span className="font-bold text-ink">{C.symptoms}: </span>
                {c.symptoms.join(', ')}
              </p>
            )}
            {c.notes && (
              <p className="text-[15px] text-body">
                <span className="font-bold text-ink">{C.notes}: </span>
                {c.notes}
              </p>
            )}
            {c.medications.length > 0 && (
              <div>
                <p className="text-[13px] font-bold text-ink">{C.medications}</p>
                <ul className="text-[15px] text-body">
                  {c.medications.map((m, j) => (
                    <li key={j}>
                      {medicationLine(m)}
                      {m.endedOn && ` · ${T.treatmentEnded}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        ))}
      </ul>
    </SectionFrame>
  )
}
