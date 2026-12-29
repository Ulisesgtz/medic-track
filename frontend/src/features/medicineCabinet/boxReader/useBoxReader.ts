import { useEffect, useState } from 'react'
import { renderCopy } from './canvas'
import { parseReading } from './parseReading'
import { detectPhoto, loadPhoto, turnPhoto } from './pipeline'
import { openReader, type Reader } from './reader'
import { readSelection } from './readRegion'
import type { BoxPhoto, DetectedWord, LoadedPhoto, Reading, ReaderDeps, Selection, Target } from './types'

/** `unopenable`: this browser cannot show the photo (specs/113 R7). */
export type ReaderStatus = 'idle' | 'detecting' | 'ready' | 'unopenable'

interface View {
  photo: BoxPhoto | null
  words: DetectedWord[]
  status: ReaderStatus
  progress: number
}

const EMPTY: View = { photo: null, words: [], status: 'idle', progress: 0 }

/**
 * What the box reader holds while the form is open. The counters make a result of an earlier photo or selection be
 * dropped: `opening` changes with another photo or closing, `detection` also with a turn, `reading` with each selection.
 * `now` is the same as the state on screen, readable by work already in progress.
 */
function createSession(show: (view: View) => void) {
  let now = EMPTY
  let reader: Reader | null = null
  let opening = 0
  let detection = 0
  let reading = 0
  let turning: Promise<void> = Promise.resolve()

  const update = (change: Partial<View>) => show((now = { ...now, ...change }))
  const progressed = (progress: number) => {
    if (now.status === 'detecting') update({ progress })
  }
  const engine = () => (reader ??= openReader(progressed))

  /** The reader for one piece of work: once that work is no longer wanted, it reads nothing more. */
  const readerWhile = (wanted: () => boolean): Pick<ReaderDeps, 'recognize'> => ({
    recognize: (image, mode) => (wanted() ? engine().recognize(image, mode) : Promise.reject(new Error('superseded'))),
  })

  function releasePhoto() {
    if (now.photo) URL.revokeObjectURL(now.photo.url)
  }

  function showPhoto(photo: LoadedPhoto) {
    releasePhoto()
    update({ photo: { ...photo, url: URL.createObjectURL(photo.image) }, words: [] })
  }

  async function detect(photo: BoxPhoto, probe: boolean) {
    const mine = ++detection
    const stillCurrent = () => mine === detection
    try {
      const found = await detectPhoto(photo, readerWhile(stillCurrent), { probe, stillCurrent })
      if (!stillCurrent()) return
      if (found.photo !== photo) showPhoto(found.photo)
      update({ words: found.words })
    } catch {
      // No words: the parent can still mark the place or type.
    }
    if (stillCurrent()) update({ status: 'ready', progress: 1 })
  }

  async function turn(opened: number) {
    if (opened !== opening || !now.photo) return
    try {
      const turned = await turnPhoto(now.photo, 90)
      if (turned && opened === opening) showPhoto(turned)
    } catch {
      // The photo stays as it was.
    }
  }

  function discard() {
    opening++
    detection++
    reading++
    releasePhoto()
  }

  return {
    async open(file: File) {
      discard()
      const mine = opening
      update({ ...EMPTY, status: 'detecting' })
      const loaded = await loadPhoto(file).catch(() => null)
      if (mine !== opening) return
      if (!loaded) return update({ status: 'unopenable' })
      showPhoto(loaded)
      await detect(now.photo!, true)
    },

    async rotate() {
      if (!now.photo) return
      const opened = opening
      detection++
      reading++
      update({ words: [], status: 'detecting', progress: 0 })
      // One turn at a time, so that two presses turn it twice.
      turning = turning.then(() => turn(opened))
      const before = detection
      await turning
      if (before === detection && opened === opening) await detect(now.photo, false)
    },

    async read(target: Target, selection: Selection): Promise<Reading | null> {
      const mine = ++reading
      const { photo, words } = now
      if (!photo) return null
      const wanted = () => mine === reading && now.photo === photo
      try {
        const text = await readSelection(photo, words, selection, { render: renderCopy, ...readerWhile(wanted) })
        return wanted() ? parseReading(target, text) : null
      } catch {
        return null
      }
    },

    /** Ends the reader and releases the photo, without touching the screen (also when it is leaving). */
    release() {
      discard()
      reader?.close()
      reader = null
      now = EMPTY
    },

    close() {
      this.release()
      show(EMPTY)
    },
  }
}

/** specs/113: the photo of a box, its words and the reading of what the parent points at. Never throws. */
export function useBoxReader() {
  const [view, setView] = useState<View>(EMPTY)
  const [session] = useState(() => createSession(setView))
  useEffect(() => () => session.release(), [session])
  return {
    ...view,
    open: (file: File) => session.open(file),
    rotate: () => session.rotate(),
    read: (target: Target, selection: Selection) => session.read(target, selection),
    close: () => session.close(),
  }
}
