import { Text, View } from '@react-pdf/renderer'
import { DOC } from '../exportText'
import type { ExportIllnessEntry } from '../types'
import { Marker } from './Marker'
import { illnessRows } from './model'
import type { PageLog } from './pageLog'
import { s } from './styles'

const COLUMNS = [s.illWhen, s.illTemperature, s.illSite, s.illSymptoms, s.illNote, s.illBy]

/**
 * «Bitácora de temperatura y síntomas» (specs/082 FR-013): the entries of the period from the newest, each with its date and hour,
 * temperature, where it was taken, symptoms, note and who wrote it down (and who corrected it). Only what was written: no color, no
 * line of reference and no word that qualifies a value (Principio I). The table's head repeats on every page.
 */
export function IllnessLog({ entries, log }: { entries: ExportIllnessEntry[]; log: PageLog }) {
  const rows = illnessRows(entries)
  return (
    <View>
      <Marker log={log} name="section:illness" edge="start" />
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{DOC.illnessTitle}</Text>
        <Text style={s.sectionCount}>{DOC.illnessCount(rows.length)}</Text>
      </View>
      <View style={s.tableHead} fixed>
        {DOC.illnessColumns.map((column, i) => (
          <Text key={column} style={COLUMNS[i]}>
            {column}
          </Text>
        ))}
      </View>
      {rows.map((row) => (
        <View key={row.id} style={s.row} wrap={false}>
          <View style={s.illWhen}>
            <Text>{row.when}</Text>
            <Text>{row.time}</Text>
          </View>
          <Text style={s.illTemperature}>{row.temperature}</Text>
          <Text style={s.illSite}>{row.site}</Text>
          <Text style={s.illSymptoms}>{row.symptoms}</Text>
          <View style={s.illNote}>
            <Text>{row.note}</Text>
            {row.corrected && <Text style={s.corrected}>{row.corrected}</Text>}
          </View>
          <Text style={s.illBy}>{row.by}</Text>
        </View>
      ))}
      <Marker log={log} name="section:illness" edge="end" />
    </View>
  )
}
