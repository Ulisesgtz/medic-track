import { formatDateShort } from '../../../../shared/date'
import { useIsDesktop } from '../../../../shared/ui/useIsDesktop'
import { DL } from '../../doctorLinkText'
import type { DoctorVaccination } from '../../types'
import { SectionFrame, cell, headCell, row } from './SectionFrame'

const T = DL.viewer
const V = T.vaccination

const detail = (v: DoctorVaccination) => [v.lot && V.lot(v.lot), v.place, v.notes].filter(Boolean).join(' · ')
const nameWithDose = (v: DoctorVaccination) => (v.doseNumber ? `${v.name} · ${V.dose(v.doseNumber)}` : v.name)

/** Cartilla de vacunación: a table on the web and a list on the phone, by date. No photos of the card. */
export function VaccinationsSection({ vaccinations }: { vaccinations: DoctorVaccination[] }) {
  const desktop = useIsDesktop()
  return (
    <SectionFrame id="doctor-vaccinations" title={T.sectionTitles.vaccinations} empty={vaccinations.length === 0}>
      {desktop ? (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={headCell}>{V.date}</th>
              <th className={headCell}>{V.name}</th>
              <th className={headCell}>{V.detail}</th>
            </tr>
          </thead>
          <tbody>
            {vaccinations.map((v, i) => (
              <tr key={i}>
                <td className={cell}>{formatDateShort(v.appliedOn)}</td>
                <td className={cell}>{nameWithDose(v)}</td>
                <td className={cell}>{detail(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="flex flex-col">
          {vaccinations.map((v, i) => (
            <li key={i} className={row}>
              <span className="text-[15px] font-extrabold text-ink">{nameWithDose(v)}</span>
              <span className="text-[15px] text-body">{formatDateShort(v.appliedOn)}</span>
              {detail(v) && <span className="text-[15px] text-body">{detail(v)}</span>}
            </li>
          ))}
        </ul>
      )}
    </SectionFrame>
  )
}
