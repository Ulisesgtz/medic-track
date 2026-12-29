import { Avatar } from '../Avatar.tsx'

// Los tres dibujos de «De la receta en papel al aviso en tu teléfono» (spec 112, mock AppWeb).

const HANDWRITING = [
  'M20 102c6-14 10-14 10 0 4-10 9-10 9 0 5-9 9-9 10 0 6-12 12-8 9 0 8-14 10-20 12-20-3 10-5 20 1 20 7-1 8-10 12-10 4 1-2 10 4 10 6-2 8-11 12-10 2 4-2 10 5 10',
  'M20 132c5-9 10-9 11 0 7-9 9-9 12-1 7-10 12-7 10 1 8 1 8-9 14-9 3 3-3 9 4 9M92 132c4-12 12-14 11-5-2 7-8 9-10 14 6-2 12-4 18-3M126 130c5-8 11-9 11 0 5-8 9-8 11 0',
  'M20 162c8-11 10-10 11 0 6-9 11-9 10 0 9-15 13-20 14-19-4 10-6 19 0 19 6-1 7-9 13-9M88 162c4-9 9-9 11 0 7-10 10-8 12 0',
]

/** La receta escrita a mano y, encima, lo que la app lee de ella. */
export function Recipe() {
  return (
    <>
      <svg width="200" viewBox="0 0 200 230" role="img" aria-label="Receta escrita a mano" className="mt-[34px] flex-none -rotate-5">
        <rect width="200" height="230" rx="10" className="fill-surface" />
        <text x="18" y="38" fontSize="17" fontWeight="800" className="fill-ink">
          Dra. Pérez
        </text>
        <text x="18" y="57" fontSize="13" className="fill-copy">
          Pediatra
        </text>
        <path d="M18 72h164" strokeWidth="3" className="stroke-bright" />
        <g strokeWidth="2.6" className="fill-none stroke-pen [stroke-linecap:round] [stroke-linejoin:round]">
          {HANDWRITING.map((line) => (
            <path key={line} d={line} />
          ))}
        </g>
      </svg>
      <div className="absolute right-[18px] bottom-5 flex flex-col rounded-[18px] bg-ink px-4 py-[13px] text-surface">
        <span className="text-base font-extrabold">Amoxicilina 250 mg</span>
        <span className="text-sm">Cada 8 horas, 7 días</span>
      </div>
    </>
  )
}

const CAPSULES = [
  { time: '06:00', taken: true },
  { time: '14:00', taken: true },
  { time: '22:00', taken: false },
]

/** El horario como cápsulas: la mitad de abajo dice si se marcó. */
export function DoseCapsules() {
  return (
    <div className="flex w-full items-end justify-center gap-2.5 px-3">
      {CAPSULES.map(({ time, taken }) => (
        <div key={time} className="flex min-h-[176px] w-[78px] min-w-0 flex-[0_1_78px] flex-col overflow-hidden rounded-[39px] bg-surface [overflow-wrap:anywhere]">
          <span className="flex flex-1 items-center justify-center text-[19px] font-black">{time}</span>
          {taken ? (
            <span className="flex flex-1 items-center justify-center bg-confirmed text-sm font-extrabold text-surface">Tomada</span>
          ) : (
            <span className="flex flex-1 items-center justify-center border-t-[3px] border-dashed border-ink text-center text-sm leading-[1.15] font-extrabold">
              Sin marcar
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/** El aviso a la hora de la toma. */
export function Notice() {
  return (
    <div className="flex w-[82%] max-w-[310px] flex-col gap-2.5">
      <div className="text-center font-display text-[62px] leading-none [overflow-wrap:anywhere]">14:00</div>
      <div className="flex items-center gap-3 rounded-[22px] bg-surface px-4 py-3.5">
        <Avatar who="mateo" size="notice" />
        <span className="flex flex-col">
          <span className="text-[17px] font-extrabold">Toca Amoxicilina</span>
          <span className="text-[15px] text-copy">Mateo, 250 mg</span>
        </span>
      </div>
    </div>
  )
}
