import { renderCopy } from './canvas'
import { parseReading } from './parseReading'
import { detectPhoto, loadPhoto, turnPhoto } from './pipeline'
import { openReader, type Reader } from './reader'
import { readSelection } from './readRegion'
import type { BoxPhoto, DetectedWord, LoadedPhoto, Reading, ReaderDeps, Selection, Target } from './types'

// What the box reader holds while the form is open (specs/113 contract, section 1). No React here: useBoxReader shows it.

/** `unopenable`: this browser cannot show the photo (R7). */
export type ReaderStatus = 'idle' | 'detecting' | 'ready' | 'unopenable'

export interface View {
  photo: BoxPhoto | null
  words: DetectedWord[]
  status: ReaderStatus
  progress: number
}

export const EMPTY: View = { photo: null, words: [], status: 'idle', progress: 0 }

/**
 * The counters make a result of an earlier photo or selection be dropped: `opening` changes with another photo or
 * closing, `detection` also with a turn, `reading` with each selection. `now` is the same as the state on screen,
 * readable by work already in progress.
 */
export interface Session {
  now: View
  show: (view: View) => void
  reader: Reader | null
  opening: number
  detection: number
  reading: number
  turning: Promise<void>
}

export const createSession = (show: Session['show']): Session => ({ now: EMPTY, show, reader: null, opening: 0, detection: 0, reading: 0, turning: Promise.resolve() })

function update(s: Session, change: Partial<View>) {
  s.now = { ...s.now, ...change }
  s.show(s.now)
}

function engine(s: Session): Reader {
  s.reader ??= openReader((progress) => {
    if (s.now.status === 'detecting') update(s, { progress })
  })
  return s.reader
}

/** The reader for one piece of work: once that work is no longer wanted, it reads nothing more. */
const readerWhile = (s: Session, wanted: () => boolean): Pick<ReaderDeps, 'recognize'> => ({
  recognize: (image, mode) => (wanted() ? engine(s).recognize(image, mode) : Promise.reject(new Error('superseded'))),
})

function releasePhoto(s: Session) {
  if (s.now.photo) URL.revokeObjectURL(s.now.photo.url)
}

function showPhoto(s: Session, loaded: LoadedPhoto): BoxPhoto {
  releasePhoto(s)
  const photo = { ...loaded, url: URL.createObjectURL(loaded.image) }
  update(s, { photo, words: [] })
  return photo
}

async function detect(s: Session, photo: BoxPhoto, probe: boolean) {
  const mine = ++s.detection
  const stillCurrent = () => mine === s.detection
  try {
    const found = await detectPhoto(photo, readerWhile(s, stillCurrent), { probe, stillCurrent })
    if (!stillCurrent()) return
    if (found.photo !== photo) showPhoto(s, found.photo)
    update(s, { words: found.words })
  } catch {
    // No words: the parent can still mark the place or type.
  }
  if (stillCurrent()) update(s, { status: 'ready', progress: 1 })
}

/** Everything in progress or on screen stops counting. */
function discard(s: Session) {
  s.opening++
  s.detection++
  s.reading++
  releasePhoto(s)
}

export async function openPhoto(s: Session, file: File): Promise<void> {
  discard(s)
  const mine = s.opening
  update(s, { ...EMPTY, status: 'detecting' })
  const loaded = await loadPhoto(file).catch(() => null)
  if (mine !== s.opening) return
  if (!loaded) return update(s, { status: 'unopenable' })
  await detect(s, showPhoto(s, loaded), true)
}

async function turn(s: Session, opened: number) {
  if (opened !== s.opening || !s.now.photo) return
  try {
    const turned = await turnPhoto(s.now.photo, 90)
    if (turned && opened === s.opening) showPhoto(s, turned)
  } catch {
    // The photo stays as it was.
  }
}

export async function rotatePhoto(s: Session): Promise<void> {
  if (!s.now.photo) return
  const opened = s.opening
  const mine = ++s.detection
  s.reading++
  update(s, { words: [], status: 'detecting', progress: 0 })
  // One turn at a time, so that two presses turn it twice.
  s.turning = s.turning.then(() => turn(s, opened))
  await s.turning
  if (mine === s.detection && s.now.photo) await detect(s, s.now.photo, false)
}

export async function readTarget(s: Session, target: Target, selection: Selection): Promise<Reading | null> {
  const mine = ++s.reading
  const { photo, words } = s.now
  if (!photo) return null
  const wanted = () => mine === s.reading && s.now.photo === photo
  try {
    const text = await readSelection(photo, words, selection, { render: renderCopy, ...readerWhile(s, wanted) })
    return wanted() ? parseReading(target, text) : null
  } catch {
    return null
  }
}

/** Ends the reader and releases the photo, without touching the screen (also when it is leaving). */
export function releaseSession(s: Session): void {
  discard(s)
  s.reader?.close()
  s.reader = null
  s.now = EMPTY
}

export function closeSession(s: Session): void {
  releaseSession(s)
  s.show(EMPTY)
}
