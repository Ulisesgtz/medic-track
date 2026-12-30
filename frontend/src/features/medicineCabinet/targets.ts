import type { Target } from './boxReader/types'
import { CABINET } from './cabinetText'

// specs/113 FR-007: the data the photo can fill, in the order they are asked.

export const TARGETS: Target[] = ['name', 'strength', 'expires']
export const TARGET_LABEL: Record<Target, string> = { name: CABINET.name, strength: CABINET.strength, expires: CABINET.expires }
