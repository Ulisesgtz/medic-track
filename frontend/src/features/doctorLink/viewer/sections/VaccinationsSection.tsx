import { formatDateShort } from '../../../../shared/date'
import { DL } from '../../doctorLinkText'
import type { DoctorVaccination } from '../../types'
import { DataTable, PairList, SectionCard } from '../parts'
import { useViewerDesktop } from '../useViewerDesktop'

const T = DL.viewer
const V = T.vaccination

const COLUMNS = [
  { label: V.name, width: '20%' },
  { label: V.dose, width: '14%' },
  { label: V.date, width: '18%' },
  { label: V.lot, width: '12%' },
  { label: V.place, width: '18%' },
  { label: V.notes, width: '18%' },
]

const dose = (v: DoctorVaccination) => (v.doseNumber ? V.doseNumber(v.doseNumber) : null)

/** Cartilla de vacunación: a table on the web and a list on the phone, as the family wrote it. No photos of the card. */
export function VaccinationsSection({ vaccinations }: { vaccinations: DoctorVaccination[] }) {
  const desktop = useViewerDesktop()
  return (
    <SectionCard
      id="doctor-vaccinations"
      title={T.sectionTitles.vaccinations}
      empty={vaccinations.length === 0}
    >
      {desktop ? (
        <DataTable
          columns={COLUMNS}
          rows={vaccinations.map((v) => [
            v.name,
            dose(v),
            formatDateShort(v.appliedOn),
            v.lot,
            v.place,
            v.notes,
          ])}
        />
      ) : (
        <PairList
          items={vaccinations.map((v) => ({
            title: v.name,
            pairs: [
              { label: V.dose, value: dose(v) },
              { label: V.date, value: formatDateShort(v.appliedOn) },
              { label: V.lot, value: v.lot },
              { label: V.place, value: v.place },
              { label: V.notes, value: v.notes },
            ],
          }))}
        />
      )}
    </SectionCard>
  )
}
