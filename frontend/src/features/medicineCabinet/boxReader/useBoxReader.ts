import { useEffect, useState } from 'react'
import { closeSession, createSession, EMPTY, openPhoto, readTarget, releaseSession, rotatePhoto, type View } from './session'
import type { Selection, Target } from './types'

/** specs/113: the photo of a box, its words and the reading of what the parent points at. Never throws. */
export function useBoxReader() {
  const [view, setView] = useState<View>(EMPTY)
  const [session] = useState(() => createSession(setView))
  useEffect(() => () => releaseSession(session), [session])
  return {
    ...view,
    open: (file: File) => openPhoto(session, file),
    rotate: () => rotatePhoto(session),
    read: (target: Target, selection: Selection) => readTarget(session, target, selection),
    close: () => closeSession(session),
  }
}
