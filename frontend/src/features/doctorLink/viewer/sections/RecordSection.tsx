import type { ReactNode } from 'react'
import { RECORD } from '../../../childRecord/recordText'
import { DL } from '../../doctorLinkText'
import type { DoctorRecord } from '../../types'
import { SectionFrame, row } from './SectionFrame'

const T = DL.viewer

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={row}>
      <dt className="text-[13px] font-bold text-ink">{label}</dt>
      <dd className="text-[15px] text-body">{children}</dd>
    </div>
  )
}

/** A list of lines, or «Sin anotar» when the family wrote none. */
function Lines({ lines }: { lines: string[] }) {
  if (lines.length === 0) return <>{T.record.none}</>
  return (
    <ul>
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  )
}

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ')
const kindName = (kind: string | null) => (kind ? (RECORD.kinds[kind as keyof typeof RECORD.kinds] ?? kind) : null)

/** Ficha: what the family wrote of the child's permanent record, as it was written. */
export function RecordSection({ record }: { record: DoctorRecord }) {
  const p = record.pediatrician
  const pediatrician = p ? joined(p.name, p.phone, p.office) : ''
  const allergies = record.allergies.map((a) => joined(a.name, kindName(a.kind), a.note))
  const conditions = record.conditions.map((c) => joined(c.name, c.note))
  const empty = !record.bloodType && allergies.length === 0 && conditions.length === 0 && !pediatrician
  return (
    <SectionFrame id="doctor-record" title={T.sectionTitles.record} empty={empty}>
      <dl className="flex flex-col">
        <Field label={T.record.blood}>{record.bloodType ?? T.record.none}</Field>
        <Field label={T.record.allergies}>
          <Lines lines={allergies} />
        </Field>
        <Field label={T.record.conditions}>
          <Lines lines={conditions} />
        </Field>
        <Field label={T.record.pediatrician}>{pediatrician || T.record.none}</Field>
      </dl>
    </SectionFrame>
  )
}
