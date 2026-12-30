import { useId, useState, type KeyboardEvent } from 'react'
import { orderForReading } from './boxReader/geometry'
import type { Box, BoxPhoto, DetectedWord, Selection, Size } from './boxReader/types'
import { CABINET } from './cabinetText'
import type { usePhotoGestures } from './usePhotoGestures'

// specs/113 (mock «pantalla-foto»): the photo dimmed, the detected words lit, what is chosen with a thick border and a check (never
// only color) and the marked zone dashed. The words are buttons for keyboard and screen reader; fingers are read by the stage.

/** A word this tall on screen, with the whole photo in sight, gets a thin border; smaller print is only lit. */
const BIG_LETTER = 9
const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** The box with a little air, for the light and the borders. */
function airy({ left, top, width, height }: Box) {
  const air = height * 0.12
  return { x: left - air, y: top - air, width: width + 2 * air, height: height + 2 * air, rx: height * 0.15 }
}

const percent = (value: number, total: number) => `${(100 * value) / total}%`

const placed = (box: Box, photo: Size) => ({
  left: percent(box.left, photo.width),
  top: percent(box.top, photo.height),
  width: percent(box.width, photo.width),
  height: percent(box.height, photo.height),
})

function Zone({ box }: { box: Box }) {
  const rect = { x: box.left, y: box.top, width: box.width, height: box.height, rx: box.height * 0.08 }
  return (
    <g data-testid="zone">
      <rect {...rect} vectorEffect="non-scaling-stroke" className="fill-none stroke-on-bright stroke-[5]" />
      <rect {...rect} vectorEffect="non-scaling-stroke" strokeDasharray="9 6" className="fill-none stroke-bright stroke-[3]" />
    </g>
  )
}

interface LayerProps {
  photo: BoxPhoto
  words: DetectedWord[]
  chosen: number[]
  zone: Box | null
  /** While the text is still being looked for the photo is shown as it is. */
  searching: boolean
  /** Screen pixels per photo pixel with the whole photo in sight. */
  fit: number
}

function Marks({ photo, words, chosen, zone, searching, fit }: LayerProps) {
  const mask = useId()
  return (
    <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
      <mask id={mask}>
        <rect width={photo.width} height={photo.height} fill="white" />
        {words.map((w) => (
          <rect key={w.id} {...airy(w.box)} fill="black" />
        ))}
        {zone && <rect x={zone.left} y={zone.top} width={zone.width} height={zone.height} fill="black" />}
      </mask>
      {(!searching || zone) && <rect data-testid="dim" width={photo.width} height={photo.height} mask={`url(#${mask})`} className="fill-on-bright opacity-50" />}
      {words.map((w) => {
        if (chosen.includes(w.id)) {
          return (
            <g key={w.id}>
              <rect {...airy(w.box)} vectorEffect="non-scaling-stroke" className="fill-none stroke-on-bright stroke-[4.5]" />
              <rect {...airy(w.box)} vectorEffect="non-scaling-stroke" className="fill-none stroke-bright stroke-[2.75]" />
            </g>
          )
        }
        return w.box.height * fit >= BIG_LETTER ? <rect key={w.id} {...airy(w.box)} vectorEffect="non-scaling-stroke" className="fill-none stroke-white stroke-[1.2] opacity-85" /> : null
      })}
      {zone && <Zone box={zone} />}
    </svg>
  )
}

/** The check on the first chosen word, in reading order. */
function Check({ box, photo }: { box: Box; photo: Size }) {
  return (
    <span data-testid="check" aria-hidden="true" style={{ left: percent(box.left, photo.width), top: percent(box.top, photo.height) }} className="pointer-events-none absolute -translate-x-[21px] -translate-y-[19px]">
      <svg viewBox="-12 -12 24 24" className="h-6 w-6">
        <circle r="11" className="fill-bright stroke-on-bright stroke-2" />
        <path d="M-5 0l3.5 4L5-4" className="fill-none stroke-on-bright stroke-[2.8] [stroke-linecap:round] [stroke-linejoin:round]" />
      </svg>
    </span>
  )
}

interface WordsProps {
  photo: BoxPhoto
  words: DetectedWord[]
  chosen: number[]
  onWord: (id: number) => void
  onFocusWord: (box: Box) => void
}

/** One stop of the tab key; the arrows go through the words in reading order. */
function WordButtons({ photo, words, chosen, onWord, onFocusWord }: WordsProps) {
  const [active, setActive] = useState<number | null>(null)
  const stop = words.some((w) => w.id === active) ? active : words[0]?.id
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(at + step + buttons.length) % buttons.length].focus()
  }
  return (
    <div role="group" aria-label={CABINET.picker.words} onKeyDown={onKeyDown}>
      {words.map((w) => (
        <button
          key={w.id}
          type="button"
          tabIndex={w.id === stop ? 0 : -1}
          aria-label={w.text}
          aria-pressed={chosen.includes(w.id)}
          onClick={() => onWord(w.id)}
          onFocus={() => {
            setActive(w.id)
            onFocusWord(w.box)
          }}
          style={placed(w.box, photo)}
          className="pointer-events-none absolute focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-bright"
        />
      ))}
    </div>
  )
}

interface Props {
  web: boolean
  searching: boolean
  photo: BoxPhoto | null
  words: DetectedWord[]
  selection: Selection | null
  moving: boolean
  gestures: ReturnType<typeof usePhotoGestures>
  onWord: (id: number) => void
}

/** The chosen words and the zone to draw: the one being dragged over the one already marked. */
function pointedAt(selection: Selection | null, draft: Box | null): { chosen: number[]; zone: Box | null } {
  if (selection?.kind === 'words') return { chosen: selection.ids, zone: draft }
  return { chosen: [], zone: draft ?? selection?.box ?? null }
}

export function PhotoStage({ web, searching, photo, words, selection, moving, gestures, onWord }: Props) {
  const { stageRef, handlers, view, draft, reveal } = gestures
  const ordered = orderForReading(words)
  const { chosen, zone } = pointedAt(selection, draft)
  const first = ordered.find((w) => chosen.includes(w.id))
  const cursor = moving ? 'cursor-grab' : 'cursor-crosshair'
  return (
    <div data-testid="photo-stage" ref={stageRef} {...handlers} className={`relative flex-1 touch-none overflow-hidden bg-band select-none ${web ? 'min-h-0' : 'min-h-[180px]'} ${cursor}`}>
      {photo && (
        <div className="absolute" style={{ left: view.left, top: view.top, width: photo.width * view.scale, height: photo.height * view.scale }}>
          <img src={photo.url} alt={CABINET.photoLabel} draggable={false} className="pointer-events-none h-full w-full max-w-none" />
          <Marks photo={photo} words={ordered} chosen={chosen} zone={zone} searching={searching} fit={gestures.fit} />
          {first && <Check box={first.box} photo={photo} />}
          <WordButtons photo={photo} words={ordered} chosen={chosen} onWord={onWord} onFocusWord={reveal} />
        </div>
      )}
    </div>
  )
}
