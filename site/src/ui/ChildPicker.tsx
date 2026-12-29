import type { ReactNode } from 'react'
import { SAMPLE_CHILDREN, type SampleChild } from '../../content/sampleChildren.ts'
import { Peg } from './Peg.tsx'
import { cn } from './cn.ts'

// La ficha por hijo (spec 112, R9): tres botones de opción y CSS con `:has()`, sin JavaScript. Las tres fichas van en el HTML;
// un navegador sin `:has()` ve siempre la de Mateo. Las clases se escriben completas para que Tailwind las genere.

const STYLES: Record<SampleChild['id'], { option: string; card: string }> = {
  mateo: { option: 'has-checked:bg-bright', card: 'flex bg-bright group-has-[#hijo-sofia:checked]/picker:hidden group-has-[#hijo-leo:checked]/picker:hidden' },
  sofia: { option: 'has-checked:bg-hint-border', card: 'hidden bg-hint-border group-has-[#hijo-sofia:checked]/picker:flex' },
  leo: { option: 'has-checked:bg-confirmed-soft', card: 'hidden bg-confirmed-soft group-has-[#hijo-leo:checked]/picker:flex' },
}

const OPTION =
  'relative flex min-h-[172px] min-w-min flex-1 basis-0 cursor-pointer flex-col items-center gap-3 overflow-hidden rounded-[32px] border-4 border-transparent bg-surface px-1.5 pt-[18px] has-checked:border-ink has-focus-visible:outline-4 has-focus-visible:outline-offset-4 has-focus-visible:outline-ink tab:min-h-[190px]'

/** La tarjeta del hijo. Se recorta por abajo: el personaje asoma, y con la letra grande la caja crece en vez de cortar. */
function Option({ child }: { child: SampleChild }) {
  return (
    <label className={cn(OPTION, STYLES[child.id].option)}>
      <input type="radio" name="hijo" id={`hijo-${child.id}`} defaultChecked={child.id === 'mateo'} autoComplete="off" className="sr-only" />
      <span className="font-display text-2xl leading-none">{child.name}</span>
      {/* La caja de alto fijo deja el dibujo pegado abajo sin estirar la tarjeta. */}
      <span className="relative h-0 w-full flex-1">
        <Peg who={child.id} className="absolute top-0 left-1/2 w-28 max-w-full -translate-x-1/2" />
      </span>
    </label>
  )
}

const FIELDS: Array<[keyof SampleChild, string]> = [
  ['lastVaccine', 'Última vacuna anotada'],
  ['lastMeasure', 'Última medida'],
  ['allergies', 'Alergias'],
  ['lastVisit', 'Última consulta'],
]

function Sheet({ child }: { child: SampleChild }) {
  return (
    <div data-card className={cn('flex-col gap-[26px] rounded-[44px] px-9 py-[38px]', STYLES[child.id].card)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-display text-[42px] leading-none">{child.name}</h3>
        <span className="text-[19px] font-bold">{child.age}</span>
      </div>
      <dl className="grid grid-cols-1 gap-[15px] tab:grid-cols-2 tab:gap-x-5 tab:gap-y-6">
        {FIELDS.map(([field, label]) => (
          <div key={field} className="flex flex-col gap-0.5">
            <dt className="text-base font-semibold">{label}</dt>
            <dd className="text-[22px] leading-[1.25] font-extrabold">{child[field]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-base leading-normal font-semibold">También guardas estudios, suplementos, actividades y citas, y puedes exportar su historial a PDF.</p>
    </div>
  )
}

/** A la izquierda el título de la sección y las tres tarjetas; a la derecha, la ficha del elegido. */
export function ChildPicker({ intro, className }: { intro: ReactNode; className?: string }) {
  return (
    <div className={cn('group/picker', className)}>
      <div className="flex flex-col gap-[26px]">
        {intro}
        <fieldset className="flex min-w-0 flex-wrap gap-3">
          <legend className="sr-only">Hijo del ejemplo</legend>
          {SAMPLE_CHILDREN.map((child) => (
            <Option key={child.id} child={child} />
          ))}
        </fieldset>
      </div>
      <div aria-live="polite">
        {SAMPLE_CHILDREN.map((child) => (
          <Sheet key={child.id} child={child} />
        ))}
      </div>
    </div>
  )
}
