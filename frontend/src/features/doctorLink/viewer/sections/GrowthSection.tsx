import { formatDateShort } from '../../../../shared/date'
import { DL } from '../../doctorLinkText'
import type { DoctorMeasurement } from '../../types'
import { DataTable, PairList, SectionCard } from '../parts'
import { useViewerDesktop } from '../useViewerDesktop'

const T = DL.viewer
const G = T.growth

const COLUMNS = [
  { label: G.date, width: '24%' },
  { label: G.weight, width: '18%' },
  { label: G.height, width: '18%' },
  { label: G.note, width: '40%' },
]

// The numbers as they were recorded: no unit in the value (the column says it), no reading of them.
const num = (n: number | null) => (n === null ? null : String(n))

/** Crecimiento: the measures as a table on the web and a list on the phone. No chart and no reading of any of them. */
export function GrowthSection({ measurements }: { measurements: DoctorMeasurement[] }) {
  const desktop = useViewerDesktop()
  return (
    <SectionCard
      id="doctor-growth"
      title={T.sectionTitles.growth}
      empty={measurements.length === 0}
    >
      {desktop ? (
        <DataTable
          columns={COLUMNS}
          rows={measurements.map((m) => [
            formatDateShort(m.measuredOn),
            num(m.weightKg),
            num(m.heightCm),
            m.note,
          ])}
        />
      ) : (
        <PairList
          items={measurements.map((m) => ({
            title: formatDateShort(m.measuredOn),
            pairs: [
              { label: G.weight, value: num(m.weightKg) },
              { label: G.height, value: num(m.heightCm) },
              { label: G.note, value: m.note },
            ],
          }))}
        />
      )}
    </SectionCard>
  )
}
