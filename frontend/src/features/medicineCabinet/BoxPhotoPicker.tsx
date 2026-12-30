import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBodyScrollLock } from '../../shared/ui/useBodyScrollLock'
import { useDialogHost } from '../../shared/ui/dialogHost'
import { useDialogKeyboard } from '../../shared/ui/useDialogKeyboard'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import type { Reading, Target } from './boxReader/types'
import { CABINET } from './cabinetText'
import { PhotoStage } from './PhotoStage'
import { PickerData } from './PickerData'
import { TARGET_LABEL } from './targets'
import { pickerMessage } from './pickerMessage'
import { PickerPanel } from './PickerPanel'
import { PickerTools } from './PickerTools'
import { usableReading, usePickerReading, type BoxReader } from './usePickerReading'
import { usePhotoGestures } from './usePhotoGestures'

// specs/113 contract, section 3 (mock «pantalla-foto»): the parent points at each datum on the photo of the box; nothing reaches the
// form until «Usar». It knows nothing of the API and saves nothing.

interface Props {
  reader: BoxReader
  /** The data to ask, in order: the three of a new photo, or the one of a field. */
  targets: Target[]
  /** What the fields say now. */
  values: Record<Target, string>
  /** The fields that hold something taken from the photo. */
  accepted: Target[]
  /** A name the family already wrote that shows in the photo. */
  knownName?: string
  opener: React.RefObject<HTMLElement | null>
  onAccept: (reading: Reading) => void
  onClose: () => void
}

/** The dialog's keyboard and the page behind; `onClose` may change between renders without stealing the focus. */
function useModal(opener: Props['opener'], onClose: () => void) {
  const dialog = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const latest = useRef(onClose)
  useLayoutEffect(() => {
    latest.current = onClose
  })
  const close = useCallback(() => latest.current(), [])
  useDialogKeyboard(dialog, first, opener, false, close)
  useBodyScrollLock()
  return { dialog, first }
}

/** Which datum is being asked; after the last one the screen closes. */
function useSteps(targets: Target[], onClose: () => void, dialog: React.RefObject<HTMLElement | null>, first: React.RefObject<HTMLElement | null>) {
  const [index, setIndex] = useState(0)
  // The button that was pressed may be gone: the focus stays in the dialog.
  useEffect(() => {
    if (index && !dialog.current?.contains(document.activeElement)) first.current?.focus()
  }, [index, dialog, first])
  const next = () => (index + 1 < targets.length ? setIndex(index + 1) : onClose())
  return [targets[index], next] as const
}

export function BoxPhotoPicker({ reader, targets, values, accepted, knownName, opener, onAccept, onClose }: Props) {
  const web = useIsDesktop()
  const host = useDialogHost()
  const { dialog, first } = useModal(opener, onClose)
  const [target, next] = useSteps(targets, onClose, dialog, first)
  const [moving, setMoving] = useState(false)
  const pick = usePickerReading(reader, target)
  const gestures = usePhotoGestures({ photo: reader.photo, words: reader.words, moving, onWord: pick.tapWord, onZone: pick.markZone })

  const use = (reading: Reading) => {
    onAccept(reading)
    next()
  }
  const message = pickerMessage({ web, target, status: pick.status, detecting: reader.status === 'detecting', hasWords: reader.words.length > 0, moving })
  const review =
    pick.status === 'reviewing' ? { text: pick.text, onText: pick.setText, usable: usableReading(target, pick.text), current: values[target] } : null
  // Only as a shortcut while nothing is pointed at.
  const known = target === 'name' && pick.status === 'choosing' && !moving ? knownName : undefined

  const title = <span className={`text-[17px] font-extrabold ${web ? 'text-ink' : 'text-white'}`}>{CABINET.photoLabel}</span>
  const done = (
    <button
      ref={first}
      type="button"
      onClick={onClose}
      className={`min-h-11 cursor-pointer rounded-[14px] border-2 px-[18px] text-[15px] font-extrabold ${web ? 'border-action text-action' : 'border-bright text-bright'}`}
    >
      {CABINET.picker.done}
    </button>
  )
  const data = <PickerData web={web} current={target} values={values} accepted={accepted} />
  const stage = <PhotoStage web={web} searching={reader.status === 'detecting'} photo={reader.photo} words={reader.words} selection={pick.selection} moving={moving} gestures={gestures} onWord={pick.tapWord} />
  const tools = (
    <PickerTools
      web={web}
      moving={moving}
      onZoomIn={gestures.zoomIn}
      onZoomOut={gestures.zoomOut}
      onRotate={() => {
        pick.reset()
        void reader.rotate()
      }}
      onMove={() => setMoving((m) => !m)}
    />
  )
  const panel = (
    <PickerPanel
      web={web}
      target={target}
      label={TARGET_LABEL[target]}
      message={message}
      progress={reader.progress}
      review={review}
      known={known}
      onKnown={() => knownName && use({ target: 'name', text: knownName })}
      onSkip={next}
      onUse={use}
    />
  )

  const props = { role: 'dialog', 'aria-modal': true, 'aria-label': CABINET.photoLabel, ref: dialog }
  return createPortal(
    web ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-band/60 p-4">
        <div {...props} className="grid h-full max-h-[720px] w-full max-w-[1120px] grid-cols-[minmax(0,1fr)_384px] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-[24px] bg-surface font-medium">
          <div className="flex min-h-0 min-w-0 flex-col bg-band">
            {stage}
            {tools}
          </div>
          <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto px-7 pt-6 pb-7 text-body">
            <div className="mb-2 flex items-center justify-between">
              {title}
              {done}
            </div>
            {panel}
            {data}
          </div>
        </div>
      </div>
    ) : (
      <div {...props} className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-band pt-[env(safe-area-inset-top)] font-medium text-body">
        <div className="flex h-[60px] flex-none items-center justify-between pr-4 pl-5">
          {title}
          {done}
        </div>
        {data}
        {stage}
        {tools}
        <div className="flex-none rounded-t-[24px] bg-surface pb-[env(safe-area-inset-bottom)]">{panel}</div>
      </div>
    ),
    host,
  )
}
