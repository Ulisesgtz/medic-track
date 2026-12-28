// specs/110 (contracts/revelado.md): which sections of a screen are shown, from top to bottom. Pure: the region keeps what
// has answered (it never un-answers) and whether the clock ran out, so what is shown is never hidden again.

/** The column of a section. On the phone everything is `main`. */
export type RevealTrack = 'top' | 'main' | 'side' | 'bottom'

/** How long to wait for the next answer before showing what is ready (research R3). */
export const STALL_MS = 3000

export interface RevealSlotInfo {
  id: string
  track: RevealTrack
  /** May not exist (research R4): it draws no shape while it waits, only once the clock ran out. */
  optional?: boolean
  /**
   * Nothing below it is drawn until it is shown, because its height can't be guessed and whatever stood below would jump (the
   * phone's «Hoy», specs/110). The clock running out lifts it, so that what is ready can be seen.
   */
  holdsBelow?: boolean
}

export type Revealed = 'content' | 'skeleton' | 'nothing'

/** The columns a column waits for, besides what is above it in its own. */
const AFTER: Record<RevealTrack, RevealTrack[]> = {
  top: [],
  main: ['top'],
  side: ['top'],
  bottom: ['top', 'main', 'side'],
}

/** What a section draws: its content once it answered and it is its turn (or the clock ran out). */
function revealed(answered: boolean, inTurn: boolean, released: boolean, optional: boolean | undefined): Revealed {
  if (answered && (inTurn || released)) return 'content'
  return optional && !released ? 'nothing' : 'skeleton'
}

/** While the first section that holds back is not shown, nothing below it is drawn. */
function holdBack(slots: RevealSlotInfo[], result: Record<string, Revealed>) {
  const at = slots.findIndex((slot) => slot.holdsBelow)
  if (at < 0 || result[slots[at].id] === 'content') return
  for (const slot of slots.slice(at + 1)) result[slot.id] = 'nothing'
}

export function revealState(slots: RevealSlotInfo[], settled: ReadonlySet<string>, released: boolean): Record<string, Revealed> {
  const unfinished = new Set(slots.filter((slot) => !settled.has(slot.id)).map((slot) => slot.track))
  // Columns with a section still waiting above the one being looked at: within a column, each waits for every one before it.
  const waiting = new Set<RevealTrack>()
  const result: Record<string, Revealed> = {}
  for (const slot of slots) {
    const inTurn = !waiting.has(slot.track) && !AFTER[slot.track].some((track) => unfinished.has(track))
    const answered = settled.has(slot.id)
    if (!answered) waiting.add(slot.track)
    result[slot.id] = revealed(answered, inTurn, released, slot.optional)
  }
  if (!released) holdBack(slots, result)
  return result
}
