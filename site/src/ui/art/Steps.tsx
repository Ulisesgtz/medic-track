import { Avatar } from '../Avatar.tsx'
import { Paper } from './Paper.tsx'

// Los tres dibujos de «De la receta en papel al aviso en tu teléfono» (spec 112, mock AppWeb).

/** La receta escrita a mano y, encima, lo que la app lee de ella. */
export function Recipe() {
  return (
    <>
      <Paper width={200} label="Receta escrita a mano" className="mt-[34px] -rotate-5" />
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
        <div key={time} className="grid min-h-[176px] w-[78px] min-w-0 flex-[0_1_78px] grid-rows-2 overflow-hidden rounded-[39px] bg-surface [overflow-wrap:anywhere]">
          <span className="flex items-center justify-center text-[19px] font-black">{time}</span>
          {taken ? (
            <span className="flex items-center justify-center bg-confirmed text-sm font-extrabold text-surface">Tomada</span>
          ) : (
            <span className="flex items-center justify-center border-t-[3px] border-dashed border-ink text-center text-sm leading-[1.15] font-extrabold">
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
