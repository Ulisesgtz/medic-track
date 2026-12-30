import { Peg } from './Peg.tsx'
import type { CharacterId } from './characters.ts'
import { cn } from './cn.ts'

// La familia de la portada, asomando del borde del hero junto a las marcas de estatura de la pared (spec 112, mock AppWeb).
// Hasta 1160 px no van la abuela, Leo ni las marcas. Si no caben (junto al teléfono), los personajes encogen juntos.

/** En teléfono los cuatro se reparten el ancho; desde 821 px cada uno mide lo suyo y puede encoger. */
const FIGURE = 'w-1/4 min-w-0 tab:shrink'
const ADULT = '-mb-[26px] tab:w-[124px]'

const ADULTS: Array<[CharacterId, string]> = [
  ['abuela', cn('hidden web:block', ADULT)],
  ['papa', ADULT],
  ['mama', ADULT],
]
const KIDS: Array<[CharacterId, string]> = [
  ['sofia', '-mb-[22px] tab:w-[118px]'],
  ['mateo', '-mb-[22px] tab:w-[116px]'],
  ['leo', 'hidden web:block -mb-[22px] tab:w-[110px]'],
]

const MARKS = [
  { label: 'Sofía, 6 años', at: 'bottom-32', line: 'w-[54px]' },
  { label: 'Mateo, 2 años', at: 'bottom-[103px]', line: 'w-11' },
  { label: 'Mateo, 1 año', at: 'bottom-[74px]', line: 'w-7' },
]

function figures(list: Array<[CharacterId, string]>) {
  return list.map(([who, size]) => <Peg key={who} who={who} className={cn(FIGURE, size)} />)
}

export function FamilyRow({ className }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="Una familia de muñequitos en forma de cápsula junto a las marcas de estatura de la pared"
      className={cn('relative -mx-2.5 -mt-10 flex min-w-0 items-end justify-center tab:static tab:mt-[34px] tab:-mr-10 tab:-ml-3.5 tab:justify-start', className)}
    >
      {figures(ADULTS)}
      <div className="relative mr-1.5 ml-3.5 hidden h-[200px] w-[150px] flex-none web:block">
        {MARKS.map(({ label, at, line }) => (
          <div key={label} className={cn('absolute left-0 flex items-center gap-2 whitespace-nowrap', at)}>
            <span className={cn('h-[3px] rounded-sm bg-ink', line)} />
            <span className="text-sm font-bold">{label}</span>
          </div>
        ))}
      </div>
      {figures(KIDS)}
    </div>
  )
}
