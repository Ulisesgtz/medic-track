import type { Doctor } from './types'

/** Lower case without Spanish accents (and ñ → n): the same comparison `doctors.Fold` makes in the server. */
export const fold = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

// The «Dr.» or «Dra.» a name may start with: it does not decide where the doctor goes in the list.
const LEADING_TITLE = /^dra?\.?\s+/i

/** What a name is ordered by: without a leading «Dr.»/«Dra.» and folded. «Dra. Laura Méndez» sorts as «laura mendez». */
export function sortKey(name: string): string {
  return fold(name.trim().replace(LEADING_TITLE, ''))
}

/** The alphabetical order the server gives (R7), so a doctor just added or searched is placed the same way. */
export function sortDoctors<T extends Pick<Doctor, 'id' | 'name'>>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const ka = sortKey(a.name)
    const kb = sortKey(b.name)
    if (ka !== kb) return ka < kb ? -1 : 1
    if (a.name !== b.name) return a.name < b.name ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}
