import type { ReactNode } from 'react'
import { RECORD } from '../../../childRecord/recordText'
import { DL } from '../../doctorLinkText'
import type { DoctorRecord } from '../../types'
import { Group, Pair, SectionCard, SoftBox, Value } from '../parts'
import { useViewerDesktop } from '../useViewerDesktop'

const T = DL.viewer
const R = T.record

const kindName = (kind: string | null) =>
  kind ? (RECORD.kinds[kind as keyof typeof RECORD.kinds] ?? kind) : null

/** One recorded thing (an allergy, a condition, the pediatrician) as a soft grouping: its name, then its fields. */
function Entry({
  name,
  children,
  loose = false,
}: {
  name: string | null
  children: ReactNode
  loose?: boolean
}) {
  return (
    <SoftBox className="print:py-0.5">
      <div
        className={`flex flex-col px-3.5 py-2.5 print:gap-0 ${loose ? 'gap-2' : 'gap-1.5'} print:px-0 print:py-0`}
      >
        {name ? (
          <span className="text-base leading-[1.3] font-extrabold text-ink print:text-sm print:text-black">
            {name}
          </span>
        ) : (
          <Value />
        )}
        <div
          className={`flex flex-wrap gap-x-[18px] print:gap-x-4 print:gap-y-0 ${loose ? 'gap-y-1.5' : 'gap-y-[18px]'}`}
        >
          {children}
        </div>
      </div>
    </SoftBox>
  )
}

function Entries({ children, count }: { children: ReactNode; count: number }) {
  return count === 0 ? <Value /> : <div className="flex flex-col gap-2 print:gap-1">{children}</div>
}

/** Nothing recorded at all: no blood type, no allergy, no condition and no pediatrician (then the card says «Sin registros»). */
const isBlank = (r: DoctorRecord) =>
  !r.bloodType &&
  r.allergies.length === 0 &&
  r.conditions.length === 0 &&
  !(r.pediatrician?.name || r.pediatrician?.phone || r.pediatrician?.office)

/** Ficha: what the family wrote of the child's permanent record, as it was written; a field with nothing says «Sin anotar». */
export function RecordSection({ record }: { record: DoctorRecord }) {
  const desktop = useViewerDesktop()
  const p = record.pediatrician
  const columns = `grid gap-4 print:contents ${desktop ? 'grid-cols-2 gap-x-8' : 'grid-cols-1'}`
  return (
    <SectionCard
      id="doctor-record"
      title={T.sectionTitles.record}
      empty={isBlank(record)}
      className="print:grid print:grid-cols-2 print:gap-x-5 print:gap-y-2"
    >
      <div className={columns}>
        <Pair label={R.blood} strong>
          {record.bloodType}
        </Pair>
      </div>
      <div className={columns}>
        <Group label={R.allergies}>
          <Entries count={record.allergies.length}>
            {record.allergies.map((a, i) => (
              <Entry key={i} name={a.name}>
                <Pair label={R.kind}>{kindName(a.kind)}</Pair>
                <Pair label={R.note}>{a.note}</Pair>
              </Entry>
            ))}
          </Entries>
        </Group>
        <Group label={R.conditions}>
          <Entries count={record.conditions.length}>
            {record.conditions.map((c, i) => (
              <Entry key={i} name={c.name}>
                <Pair label={R.note}>{c.note}</Pair>
              </Entry>
            ))}
          </Entries>
        </Group>
      </div>
      <Group label={R.pediatrician}>
        {p ? (
          <Entry name={p.name} loose>
            <Pair label={R.phone}>{p.phone}</Pair>
            <Pair label={R.office}>{p.office}</Pair>
          </Entry>
        ) : (
          <Value />
        )}
      </Group>
    </SectionCard>
  )
}
