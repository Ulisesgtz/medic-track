import { Link } from 'react-router-dom'
import { bigDateText, timeText } from '../appointments/appointmentText'
import { formatDateShortNoPad } from '../../shared/date'
import { DOCTORS } from './doctorsText'
import { DoctorIcon } from './DoctorParts'
import { card } from './doctorStyles'
import type { LinkedAppointment, LinkedConsultation, LinkedSubject } from './types'

const row = 'flex min-h-16 items-center gap-2.5 px-4 py-2.5 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action'
const when = 'text-[16px] font-extrabold text-ink'
const meta = 'text-[14px] text-body [overflow-wrap:anywhere]'

/** «Mateo», «Tuya» for the session's own consultation, or the person's name for somebody else's shared one. */
const ownerOf = (s: LinkedSubject) => (s.own && s.mine ? DOCTORS.mine : s.name)

function Section({ title, count, empty, desktop, children }: { title: string; count: number; empty: string; desktop: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 className={`font-black tracking-[-0.02em] text-ink ${desktop ? 'text-[20px]' : 'text-[18px]'}`}>{title}</h2>
        <span className="text-[14px] font-bold text-muted">{count}</span>
      </div>
      {count === 0 ? (
        <p className="rounded-[14px] border-[1.5px] border-dashed border-hint-border px-4 py-3.5 text-[14px] leading-normal text-body">{empty}</p>
      ) : (
        <ul className={`${card} divide-y divide-hint-edge overflow-hidden`}>{children}</ul>
      )}
    </section>
  )
}

/** One row of the design: the date and whose it is (a chip), the line under it and, when it opens something, the chevron. */
function RowBody({ date, subject, text, desktop, opens }: { date: string; subject: LinkedSubject; text: string; desktop: boolean; opens: boolean }) {
  return (
    <>
      <span className={`flex min-w-0 flex-1 ${desktop ? 'flex-row flex-wrap items-center gap-x-3 gap-y-0.5' : 'flex-col gap-0.5'}`}>
        <span className="flex items-center gap-2">
          <span className={when}>{date}</span>
          <span className="flex-none rounded-full border-[1.5px] border-hint-border bg-surface px-2.5 py-[3px] text-[13px] font-extrabold text-ink">{ownerOf(subject)}</span>
        </span>
        <span className={meta}>{text}</span>
      </span>
      {opens && (
        <span className="text-action">
          <DoctorIcon name="chevron" />
        </span>
      )}
    </>
  )
}

function AppointmentRow({ a, desktop }: { a: LinkedAppointment; desktop: boolean }) {
  const start = new Date(a.scheduledAt)
  const to = a.subject.childId ? `/children/${a.subject.childId}/citas` : a.subject.own && a.subject.mine ? '/yo' : null
  const body = <RowBody date={`${bigDateText(start)} · ${timeText(start)}`} subject={a.subject} text={a.note} desktop={desktop} opens={to !== null} />
  return <li>{to ? <Link to={to} className={row}>{body}</Link> : <div className={row}>{body}</div>}</li>
}

function ConsultationRow({ c, desktop }: { c: LinkedConsultation; desktop: boolean }) {
  const text = c.symptoms.length > 0 ? c.symptoms.join(' · ') : DOCTORS.noSymptoms
  return (
    <li>
      <Link to={`/consultations/${c.id}`} className={row}>
        <RowBody date={formatDateShortNoPad(c.consultDate)} subject={c.subject} text={text} desktop={desktop} opens />
      </Link>
    </li>
  )
}

/**
 * «Próximas citas» and «Consultas con este doctor» of the doctor's detail (specs/099, mock B): compact rows with the date, whose it
 * is and the symptoms or the note, only of what the person looking can open (the server filters). A section with nothing says so in
 * one neutral dashed line. Nothing is ranked or counted as use (Principio I).
 */
export function LinkedSections({ appointments, consultations, desktop }: { appointments: LinkedAppointment[]; consultations: LinkedConsultation[]; desktop: boolean }) {
  return (
    <>
      <Section title={DOCTORS.upcoming} count={appointments.length} empty={DOCTORS.noUpcoming} desktop={desktop}>
        {appointments.map((a) => (
          <AppointmentRow key={a.id} a={a} desktop={desktop} />
        ))}
      </Section>
      <Section title={DOCTORS.consultations} count={consultations.length} empty={DOCTORS.noConsultations} desktop={desktop}>
        {consultations.map((c) => (
          <ConsultationRow key={c.id} c={c} desktop={desktop} />
        ))}
      </Section>
    </>
  )
}
