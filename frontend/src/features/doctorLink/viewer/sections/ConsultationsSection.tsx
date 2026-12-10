import { formatDateShort } from '../../../../shared/date'
import { DL } from '../../doctorLinkText'
import type { DoctorConsultation, DoctorMedication } from '../../types'
import { Card, Label, SectionCard, SoftBox, SoftRow, Value } from '../parts'
import { useViewerDesktop } from '../useViewerDesktop'

const T = DL.viewer
const C = T.consultation

/** «cada 6 h, 7 días» as prescribed; a medication «en caso de» has no schedule to say. */
const schedule = (m: DoctorMedication) =>
  m.kind === 'scheduled' && m.frequencyHours > 0
    ? `${C.every(m.frequencyHours)}, ${C.days(m.durationDays)}`
    : null
const startAt = (time: string | null) => (time ? time.slice(0, 5) : T.unset)

function Medication({ m }: { m: DoctorMedication }) {
  const desktop = useViewerDesktop()
  const pauta = schedule(m)
  return (
    <SoftRow>
      <div
        className={`flex gap-0.5 print:flex-row print:items-baseline print:justify-between print:gap-4 ${desktop ? 'items-baseline justify-between gap-4' : 'flex-col'}`}
      >
        <span className="text-base leading-[1.3] font-extrabold text-ink print:text-sm print:leading-[normal] print:text-black">
          {m.name}
        </span>
        {pauta && (
          <span className="text-base leading-[1.4] font-medium whitespace-nowrap text-body print:text-sm print:leading-[normal] print:text-black">
            {pauta}
          </span>
        )}
      </div>
      <span className="text-[13px] leading-[1.4] font-semibold text-body print:font-medium print:leading-[normal] print:text-print-muted">
        {`${C.indication}: ${m.indication || T.unset} · ${C.startTime}: ${startAt(m.startTime)}`}
      </span>
      {m.endedOn && (
        <span className="text-[13px] leading-[1.4] font-extrabold text-ink print:leading-[normal] print:text-print-muted">
          {C.treatmentEnded(formatDateShort(m.endedOn))}
        </span>
      )}
    </SoftRow>
  )
}

/** The symptoms as a list (two columns on the web), and on paper in one line with « · » between them. */
function Symptoms({ symptoms }: { symptoms: string[] }) {
  const desktop = useViewerDesktop()
  if (symptoms.length === 0) return <Value />
  const rows = desktop ? Math.max(2, Math.ceil(symptoms.length / 2)) : symptoms.length
  return (
    <ul
      className={`m-0 grid list-none gap-x-6 gap-y-1.5 p-0 print:block print:leading-[1.4] ${desktop ? 'grid-flow-col grid-cols-2' : 'grid-cols-1'}`}
      style={{ gridTemplateRows: `repeat(${rows}, auto)` }}
    >
      {symptoms.map((s, i) => (
        <li
          key={i}
          className="flex items-center gap-2.5 text-base leading-[normal] font-medium text-body print:inline print:text-sm print:text-black print:not-last:after:content-['_·_']"
        >
          <span
            aria-hidden="true"
            className="size-1.5 flex-none rounded-full bg-action print:hidden"
          />
          {s}
        </li>
      ))}
    </ul>
  )
}

function ConsultationCard({ c }: { c: DoctorConsultation }) {
  const desktop = useViewerDesktop()
  return (
    <Card className="print:break-inside-avoid">
      <div
        className={`flex gap-3 print:break-after-avoid ${desktop ? 'items-start justify-between' : 'flex-col'} print:flex-row print:items-baseline print:justify-between`}
      >
        <div className="flex flex-col gap-1 print:flex-row print:items-baseline print:gap-1">
          <span className="text-xs leading-[1.2] font-extrabold tracking-[0.1em] text-action uppercase print:hidden">
            {C.overline}
          </span>
          <span className="text-xl leading-tight font-black tracking-[-0.01em] text-ink print:text-base print:text-black">
            {formatDateShort(c.date)}
          </span>
          {c.doctorName && (
            <span className="text-base leading-[normal] font-medium text-body print:text-sm print:text-black print:before:mr-1 print:before:content-['·']">
              {c.doctorName}
            </span>
          )}
        </div>
        {c.recordOnly && (
          <div>
            <span className="inline-flex min-h-7 items-center rounded-full border-[1.5px] border-hint-border bg-hint px-3 text-[13px] font-bold whitespace-nowrap text-ink print:min-h-0 print:border-black print:bg-transparent print:px-2.5 print:py-px print:text-black">
              {C.recordOnly}
            </span>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2 print:mt-1.5 print:gap-px">
        <Label>{C.symptoms}</Label>
        <Symptoms symptoms={c.symptoms} />
      </div>
      <div className="flex flex-col gap-[3px] print:mt-1 print:gap-px">
        <Label>{C.notes}</Label>
        <Value>{c.notes}</Value>
      </div>
      <div className="flex flex-col gap-2 print:mt-1.5 print:gap-0.5">
        <Label>{C.medications(c.medications.length)}</Label>
        {c.medications.length === 0 ? (
          <Value />
        ) : (
          <SoftBox>
            {c.medications.map((m, i) => (
              <Medication key={i} m={m} />
            ))}
          </SoftBox>
        )}
      </div>
    </Card>
  )
}

/** Consultas: one card per visit, the most recent first, with what was written and the medications as prescribed. No doses taken. */
export function ConsultationsSection({ consultations }: { consultations: DoctorConsultation[] }) {
  const desktop = useViewerDesktop()
  if (consultations.length === 0)
    return (
      <SectionCard id="doctor-consultations" title={T.sectionTitles.consultations} empty>
        {null}
      </SectionCard>
    )
  return (
    <section
      aria-labelledby="doctor-consultations"
      className={`flex flex-col print:mt-3.5 print:gap-3 ${desktop ? 'gap-5' : 'gap-4'}`}
    >
      <h2
        id="doctor-consultations"
        className="sr-only print:not-sr-only print:break-after-avoid print:border-b-[1.5px] print:border-black print:pb-1 print:text-[17px] print:font-black print:text-black"
      >
        {T.sectionTitles.consultations}
      </h2>
      {consultations.map((c, i) => (
        <ConsultationCard key={i} c={c} />
      ))}
    </section>
  )
}
