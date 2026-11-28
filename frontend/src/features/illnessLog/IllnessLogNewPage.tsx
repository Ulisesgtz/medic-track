import { IllnessEntryEditor } from './IllnessEntryEditor'
import { useIllnessScope } from './useIllnessScope'

/**
 * `/children/:childId/bitacora/nueva`, `/yo/bitacora/nueva` (specs/082): «Anotar» as a page — the day and hour (now, editable), the
 * temperature, the symptoms, a note and, if the parent wants, the consultation it is linked to. The page itself is
 * `IllnessEntryEditor`, shared with «Corregir».
 */
export function IllnessLogNewPage() {
  return <IllnessEntryEditor scope={useIllnessScope()} />
}
