import type { ReactNode } from 'react'
import { Peg } from '../Peg.tsx'
import { cn } from '../cn.ts'
import { Paper } from './Paper.tsx'
import { DoseCapsules } from './Steps.tsx'

// Las portadas de las guías (spec 112; referencia/Blog*): adorno. Las tres primeras tienen la suya; una guía nueva lleva la genérica.

const CHECKLIST = ['Receta anterior', 'Cartilla', 'Últimas medidas', 'Tus preguntas']

interface CoverArt {
  background: string
  art: ReactNode
}

const PAPERS: CoverArt = {
  background: 'bg-bright',
  art: (
    <>
      <Paper width={190} fill="fill-hint" className="mt-10 min-w-0 -rotate-9" />
      <Paper width={190} className="mt-10 -ml-[110px] min-w-0 rotate-5" />
    </>
  ),
}

const DOSES: CoverArt = { background: 'bg-confirmed-soft', art: <DoseCapsules /> }

const LIST: CoverArt = {
  background: 'bg-hint-border',
  art: (
    <div className="flex w-[230px] max-w-[90%] -rotate-3 flex-col gap-[11px] rounded-[22px] bg-surface px-[22px] py-5">
      {CHECKLIST.map((item) => (
        <span key={item} className="flex gap-[11px] text-lg font-bold text-ink">
          <svg width="22" height="22" viewBox="0 0 24 24" className="mt-0.5 flex-none">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="3" className="fill-none stroke-confirmed [stroke-linecap:round] [stroke-linejoin:round]" />
          </svg>
          {item}
        </span>
      ))}
    </div>
  ),
}

/** Dos de la familia asomando desde abajo. */
const GENERIC: CoverArt = {
  background: 'bg-pending-soft',
  art: (
    <div className="flex w-full items-end justify-center gap-6 self-end">
      <Peg who="mama" className="-mb-[60px] w-[136px] min-w-0" />
      <Peg who="leo" className="-mb-3.5 w-[112px] min-w-0" />
    </div>
  ),
}

const COVERS: Record<string, CoverArt> = {
  'organizar-recetas-hijos': PAPERS,
  'no-olvidar-tomas-antibiotico': DOSES,
  'que-llevar-consulta-pediatra': LIST,
}

export function Cover({ slug, className }: { slug: string; className: string }) {
  const { background, art } = COVERS[slug] ?? GENERIC
  return (
    <div
      aria-hidden="true"
      data-cover={slug in COVERS ? slug : 'generic'}
      className={cn('flex items-center justify-center overflow-hidden rounded-[40px]', background, className)}
    >
      {art}
    </div>
  )
}
