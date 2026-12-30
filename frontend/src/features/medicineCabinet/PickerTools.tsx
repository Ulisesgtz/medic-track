import { CABINET } from './cabinetText'

// specs/113 (mock «pantalla-foto»): «Acercar», «Alejar», «Girar» and «Mover la foto», on the dark band under the photo.

const { picker } = CABINET
const ICONS = {
  zoomIn: 'M12 5v14M5 12h14',
  zoomOut: 'M5 12h14',
  rotate: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
}

interface Props {
  web: boolean
  moving: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onRotate: () => void
  onMove: () => void
}

export function PickerTools({ web, moving, onZoomIn, onZoomOut, onRotate, onMove }: Props) {
  const tools = [
    { key: 'zoomIn', onClick: onZoomIn },
    { key: 'zoomOut', onClick: onZoomOut },
    { key: 'rotate', onClick: onRotate },
    { key: 'move', onClick: onMove },
  ] as const
  return (
    <div className={`flex-none bg-band text-white ${web ? 'flex justify-center gap-2 p-2' : 'grid grid-cols-4 px-2'}`}>
      {tools.map(({ key, onClick }) => {
        const on = key === 'move' && moving
        return (
          <button
            key={key}
            type="button"
            aria-pressed={key === 'move' ? moving : undefined}
            onClick={onClick}
            className={`flex cursor-pointer items-center justify-center rounded-[14px] font-bold ${web ? 'min-h-11 gap-2 px-4 text-[15px]' : 'min-h-14 flex-col gap-0.5 text-[13px] leading-[1.1]'} ${on ? 'bg-bright text-on-bright' : ''}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-none stroke-current stroke-[2.2] [stroke-linecap:round] [stroke-linejoin:round]">
              <path d={ICONS[key]} />
            </svg>
            {picker[key]}
          </button>
        )
      })}
    </div>
  )
}
