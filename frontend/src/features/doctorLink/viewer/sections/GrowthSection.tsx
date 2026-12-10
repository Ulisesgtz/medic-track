import { formatDateShort } from '../../../../shared/date'
import { useIsDesktop } from '../../../../shared/ui/useIsDesktop'
import { DL } from '../../doctorLinkText'
import type { DoctorMeasurement } from '../../types'
import { SectionFrame, cell, headCell, row } from './SectionFrame'

const T = DL.viewer
const G = T.growth

const weight = (m: DoctorMeasurement) => (m.weightKg === null ? '—' : G.kg(m.weightKg))
const height = (m: DoctorMeasurement) => (m.heightCm === null ? '—' : G.cm(m.heightCm))

/** Crecimiento: the measures as a list of values by date, a table on the web. No chart and no reading of any of them. */
export function GrowthSection({ measurements }: { measurements: DoctorMeasurement[] }) {
  const desktop = useIsDesktop()
  return (
    <SectionFrame id="doctor-growth" title={T.sectionTitles.growth} empty={measurements.length === 0}>
      {desktop ? (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={headCell}>{G.date}</th>
              <th className={headCell}>{G.weight}</th>
              <th className={headCell}>{G.height}</th>
              <th className={headCell}>{G.note}</th>
            </tr>
          </thead>
          <tbody>
            {measurements.map((m, i) => (
              <tr key={i}>
                <td className={cell}>{formatDateShort(m.measuredOn)}</td>
                <td className={cell}>{weight(m)}</td>
                <td className={cell}>{height(m)}</td>
                <td className={cell}>{m.note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="flex flex-col">
          {measurements.map((m, i) => (
            <li key={i} className={row}>
              <span className="text-[15px] font-extrabold text-ink">{formatDateShort(m.measuredOn)}</span>
              <span className="text-[15px] text-body">
                {G.weight}: {weight(m)} · {G.height}: {height(m)}
              </span>
              {m.note && <span className="text-[15px] text-body">{m.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </SectionFrame>
  )
}
