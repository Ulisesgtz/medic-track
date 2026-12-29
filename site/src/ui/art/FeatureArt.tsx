import type { ReactNode } from 'react'
import { LogoMark } from '../Logo.tsx'
import { Peg } from '../Peg.tsx'
import { cn } from '../cn.ts'
import { DOSES, Dose } from './PhoneToday.tsx'

// Los cuatro dibujos de Funciones (spec 112, mock `Funciones`). Son adornos: lo que dicen está en las funciones de al lado.

function Frame({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div aria-hidden="true" data-art="feature" className={cn('flex min-h-[340px] justify-center overflow-hidden rounded-[40px]', className)}>
      {children}
    </div>
  )
}

/** Las tomas de un día. */
export function DayDoses() {
  return (
    <Frame className="items-center bg-bright px-6 py-7">
      <div className="flex w-full max-w-[330px] flex-col gap-3">
        {DOSES.map((dose) => (
          <Dose key={dose.time} {...dose} calm />
        ))}
      </div>
    </Frame>
  )
}

const MARKS = [
  { label: '6 años', at: 'bottom-[196px]', line: 'w-10' },
  { label: '5 años', at: 'bottom-[166px]', line: 'w-[30px]' },
  { label: '3 años', at: 'bottom-[130px]', line: 'w-10' },
  { label: '2 años', at: 'bottom-[92px]', line: 'w-[30px]' },
]

/** Sofía junto a las marcas de estatura de la pared. */
export function HeightWall() {
  return (
    <Frame className="items-end bg-bright px-2.5">
      <div className="relative h-[250px] w-[118px] flex-none">
        {MARKS.map(({ label, at, line }) => (
          <div key={label} className={cn('absolute left-0 flex items-center gap-2 whitespace-nowrap', at)}>
            <span className={cn('h-[3px] rounded-sm bg-ink', line)} />
            <span className="text-sm font-bold">{label}</span>
          </div>
        ))}
      </div>
      <Peg who="sofia" className="-mb-5 w-[150px] min-w-0" />
    </Frame>
  )
}

/** Abuela, mamá y Sofía. */
export function SharedFamily() {
  return (
    <Frame className="items-end bg-confirmed px-2.5">
      <Peg who="abuela" className="-mb-[60px] w-[112px] min-w-0" />
      <Peg who="mama" className="-mb-[50px] w-[118px] min-w-0" />
      <Peg who="sofia" className="-mb-[30px] w-[104px] min-w-0" />
    </Frame>
  )
}

const TILES = Array.from({ length: 12 }, (_, at) => at)

/** La pantalla de inicio de un teléfono con el icono de PediTrack. */
export function HomeIcons() {
  return (
    <Frame className="items-center bg-ink px-6 py-7">
      <div className="grid w-full grid-cols-[repeat(4,minmax(0,62px))] justify-center gap-x-4 gap-y-[18px]">
        {TILES.map((tile) => (
          <span key={tile} className="block aspect-square rounded-[17px] bg-ink-soft">
            {tile === 5 && <LogoMark size={62} onDark className="h-auto w-full" />}
          </span>
        ))}
      </div>
    </Frame>
  )
}
