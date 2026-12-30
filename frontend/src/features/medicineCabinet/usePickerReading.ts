import { useRef, useState } from 'react'
import { parseReading } from './boxReader/parseReading'
import type { Box, Reading, Selection, Target } from './boxReader/types'
import type { useBoxReader } from './boxReader/useBoxReader'

// specs/113 data-model, «Estados de la pantalla de la foto»: what was pointed at for the datum being asked and what came of it.

export type BoxReader = ReturnType<typeof useBoxReader>

interface Pick {
  /** The datum and the photo it belongs to: a pick of another one counts for nothing. */
  key: string
  /** The last request: an earlier reading that arrives late is dropped. */
  ticket: number
  selection: Selection | null
  status: 'choosing' | 'reading' | 'unreadable' | 'reviewing'
  text: string
}

const fresh = (key: string): Pick => ({ key, ticket: 0, selection: null, status: 'choosing', text: '' })

const readInto = (pick: Pick, reading: Reading | null): Pick => (reading ? { ...pick, status: 'reviewing', text: reading.text } : { ...pick, status: 'unreadable' })

/** The tapped words with that one added or taken out. */
function toggled(selection: Selection | null, id: number): Selection | null {
  const ids = selection?.kind === 'words' ? selection.ids : []
  const next = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
  return next.length ? { kind: 'words', ids: next } : null
}

/** What the field would receive from the text as corrected, or null: then it can't be used. */
export function usableReading(target: Target, text: string): Reading | null {
  if (target === 'expires') return parseReading(target, text)
  const trimmed = text.trim()
  return trimmed ? { target, text: trimmed } : null
}

export function usePickerReading(reader: BoxReader, target: Target) {
  const key = `${target} ${reader.photo?.url}`
  const [state, setState] = useState(() => fresh(key))
  const pick = state.key === key ? state : fresh(key)
  const ticket = useRef(0)

  const point = async (selection: Selection | null) => {
    const mine = ++ticket.current
    if (!selection) return setState(fresh(key))
    setState({ key, ticket: mine, selection, status: 'reading', text: '' })
    const reading = await reader.read(target, selection)
    setState((s) => (s.ticket === mine ? readInto(s, reading) : s))
  }

  return {
    selection: pick.selection,
    status: pick.status,
    text: pick.text,
    setText: (text: string) => setState((s) => ({ ...s, text })),
    tapWord: (id: number) => void point(toggled(pick.selection, id)),
    markZone: (box: Box) => void point({ kind: 'region', box }),
    reset: () => void point(null),
  }
}
