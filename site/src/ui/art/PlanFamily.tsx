import { Peg } from '../Peg.tsx'
import type { CharacterId } from '../characters.ts'
import { cn } from '../cn.ts'

// Quienes asoman detrás de cada tarjeta de Planes (spec 112, mock `Planes`): Mateo tras «Gratis» y la familia tras «Plan
// completo». Cuánto se hunde cada quien cambia en los tres diseños; las caras quedan siempre a la vista.

const ONE: Array<[CharacterId, string]> = [['mateo', '-mb-11 w-[118px]']]

const ALL: Array<[CharacterId, string]> = [
  ['abuela', 'w-1/5 max-w-[104px] -mb-[50px] tab:-mb-[66px] web:-mb-[86px] web:w-[104px]'],
  ['mama', 'w-1/5 max-w-[106px] -mb-[54px] tab:-mb-[70px] web:-mb-[92px] web:w-[106px]'],
  ['sofia', 'w-1/5 max-w-[98px] -mb-[34px] tab:-mb-[43px] web:-mb-[56px] web:w-[98px]'],
  ['mateo', 'w-1/5 max-w-[96px] -mb-[26px] tab:-mb-[33px] web:-mb-11 web:w-24'],
  ['leo', 'w-1/5 max-w-[90px] -mb-2.5 tab:-mb-3.5 web:-mb-5 web:w-[90px]'],
]

export function PlanFamily({ everyone }: { everyone: boolean }) {
  return (
    <div aria-hidden="true" data-art="plan" className="flex h-[150px] items-end justify-center overflow-hidden">
      {(everyone ? ALL : ONE).map(([who, size]) => (
        <Peg key={who} who={who} className={cn('min-w-0', size)} />
      ))}
    </div>
  )
}
