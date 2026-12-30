import { useEffect, useRef, useState } from 'react'
import type { Target } from './boxReader/types'
import { useBoxReader } from './boxReader/useBoxReader'
import { TARGETS } from './PickerData'

// specs/113: the box's photo while the form is open — the file chosen, its reader and whether the photo screen is up.

export function useBoxPhoto() {
  const reader = useBoxReader()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [removed, setRemoved] = useState(false)
  const [asking, setAsking] = useState<Target[] | null>(null)
  // Where the focus returns when the screen closes: the button pressed, or «Abrir la foto» after choosing a file.
  const pressed = useRef<HTMLElement | null>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const [opener] = useState(() => ({
    get current() {
      return pressed.current ?? openButton.current
    },
  }))

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const readable = !!file && reader.status !== 'unopenable'

  return {
    reader,
    file,
    preview,
    removed,
    /** A photo just chosen that this browser can show: only then can a datum be read from it. */
    readable,
    /** The data the photo screen is asking; null while it is not up (it needs the photo first). */
    asking: reader.photo ? asking : null,
    opener,
    openButton,
    choose: (picked: File) => {
      setFile(picked)
      setRemoved(false)
      setPreview(URL.createObjectURL(picked))
      pressed.current = null
      setAsking(TARGETS)
      void reader.open(picked)
    },
    ask: (targets: Target[], from: HTMLElement) => {
      pressed.current = from
      setAsking(targets)
    },
    done: () => setAsking(null),
    remove: () => {
      setRemoved(true)
      reader.close()
    },
  }
}
