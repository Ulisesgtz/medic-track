import { Link } from 'react-router-dom'
import { bigDateText, timeText } from '../appointments/appointmentText'
import { formatDateShortNoPad } from '../../shared/date'
import { DOCTORS } from './doctorsText'
import { card } from './doctorStyles'
import type { LinkedAppointment, LinkedConsultation, LinkedSubject } from './types'

const row = 'flex min-h-14 flex-col justify-center gap-0.5 px-[18px] py-3 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action'
const when = 'text-[15px] font-extrabold text-ink'
const meta = 'text-[14px] text-body [overflow-wrap:anywhere]'

/** «Mateo», «Tuya» for the session's own consultation, or the person's name for somebody else's shared one. */
const ownerOf = (s: LinkedSubject) => (s.own && s.mine ? DOCTORS.mine : s.name)

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 text-[17px] font-extrabold text-ink">
        {title}
        <span className="text-[14px] font-bold text-muted">{count}</span>
      </h2>
      {count === 0 ? (
        <p className="rounded-[14px] border-[1.5px] border-dashed border-hint-border px-4 py-3.5 text-[14px] leading-normal text-body">{empty}</p>
      ) : (
        <ul className={`${card} divide-y divide-hint-edge overflow-hidden`}>{children}</ul>
      )}
    </section>
  )
}

function AppointmentRow({ a }: { a: LinkedAppointment }) {
  const start = new Date(a.scheduledAt)
  const body = (
    <>
      <span className={when}>
        {bigDateText(start)} · {timeText(start)}
      </span>
      <span className={meta}>{[ownerOf(a.subject), a.note].filter((x) => x !== '').join(' · ')}</span>
    </>
  )
  const to = a.subject.childId ? `/children/${a.subject.childId}/citas` : a.subject.own && a.subject.mine ? '/yo' : null
  return <li>{to ? <Link to={to} className={row}>{body}</Link> : <div className={row}>{body}</div>}</li>
}

function ConsultationRow({ c }: { c: LinkedConsultation }) {
  return (
    <li>
      <Link to={`/consultations/${c.id}`} className={row}>
        <span className={when}>{formatDateShortNoPad(c.consultDate)}</span>
        <span className={meta}>{[ownerOf(c.subject), c.symptoms.length > 0 ? c.symptoms.join(' · ') : DOCTORS.noSymptoms].join(' · ')}</span>
      </Link>
    </li>
  )
}

/**
 * «Próximas citas» and «Consultas con este doctor» of the doctor's detail (specs/099, mock B): compact rows with the date, whose it
 * is and the symptoms or the note, only of what the person looking can open (the server filters). A section with nothing says so in
 * one neutral dashed line. Nothing is ranked or counted as use (Principio I).
 */
export function LinkedSections({ appointments, consultations }: { appointments: LinkedAppointment[]; consultations: LinkedConsultation[] }) {
  return (
    <>
      <Section title={DOCTORS.upcoming} count={appointments.length} empty={DOCTORS.noUpcoming}>
        {appointments.map((a) => (
          <AppointmentRow key={a.id} a={a} />
        ))}
      </Section>
      <Section title={DOCTORS.consultations} count={consultations.length} empty={DOCTORS.noConsultations}>
        {consultations.map((c) => (
          <ConsultationRow key={c.id} c={c} />
        ))}
      </Section>
    </>
  )
}
