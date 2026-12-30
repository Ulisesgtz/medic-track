import { Peg } from '../Peg.tsx'
import { Paper } from './Paper.tsx'

// Lo que asoma en el encabezado de cada interior (mocks de la spec 112): anchos y cuánto se hunde cada quien.

export const FEATURES_FIGURES = (
  <>
    <Peg who="mama" className="-mb-[70px] w-[150px] min-w-0" />
    <Peg who="sofia" className="-mb-[30px] w-[136px] min-w-0" />
  </>
)

export const INSTALL_FIGURES = (
  <>
    <Peg who="leo" className="-mb-4 w-[116px] min-w-0" />
    <Peg who="mateo" className="-mb-[30px] w-[136px] min-w-0" />
  </>
)

/** Instalar, «Después de instalarla». */
export const AFTER_INSTALL_FIGURES = (
  <>
    <Peg who="papa" className="-mb-24 w-[130px] min-w-0" />
    <Peg who="sofia" className="-mb-[30px] w-[118px] min-w-0" />
  </>
)

export const BLOG_FIGURES = (
  <>
    <Peg who="abuela" className="-mb-[60px] w-40 min-w-0" />
    <Peg who="leo" className="-mb-3.5 w-[124px] min-w-0" />
  </>
)

export const PRIVACY_FIGURES = (
  <>
    <Peg who="mama" eyes="closed" className="-mb-[70px] w-[138px] min-w-0" />
    <Peg who="leo" eyes="closed" className="-mb-3.5 w-[118px] min-w-0" />
    <Peg who="mateo" eyes="closed" className="-mb-9 w-[126px] min-w-0" />
  </>
)

/** Privacidad, «Tus derechos»: la abuela y el menor, asomando del borde de la sección. */
export const RIGHTS_FIGURES = (
  <>
    <Peg who="abuela" className="-mb-[70px] w-[124px] min-w-0" />
    <Peg who="mateo" className="-mb-10 w-[112px] min-w-0" />
  </>
)

const BUBBLE = 'rounded-[22px] px-[18px] py-3 text-[17px] font-extrabold'

/** Preguntas: dos globos de conversación sobre papá y mamá. */
export const FAQ_FIGURES = (
  <div className="flex min-w-0 flex-col items-end gap-3.5">
    <div className="flex flex-col items-start gap-2 pr-[26px]">
      <span className={`${BUBBLE} rounded-bl-[5px] bg-ink text-surface`}>¿Es gratis?</span>
      <span className="flex pl-[46px]">
        <span className={`${BUBBLE} rounded-br-[5px] bg-surface text-ink`}>¿Y sin internet?</span>
      </span>
    </div>
    <div className="flex min-w-0 items-end">
      <Peg who="papa" className="-mb-[110px] w-32 min-w-0" />
      <Peg who="mama" className="-mb-[90px] w-32 min-w-0" />
    </div>
  </div>
)

/** Una guía: dos recetas, una encima de otra. */
export const ARTICLE_FIGURES = (
  <div className="flex h-[260px] items-end tab:mb-8">
    <Paper width={180} fill="fill-hint" className="mt-10 -rotate-9" />
    <Paper width={180} className="mt-10 -ml-[100px] rotate-5" />
  </div>
)

/** El cierre de Preguntas: papá, Leo y Mateo. */
export const CLOSE_FIGURES = (
  <>
    <Peg who="papa" className="-mb-[90px] w-[120px] min-w-0" />
    <Peg who="leo" className="-mb-[26px] w-[104px] min-w-0" />
    <Peg who="mateo" className="-mb-10 w-[112px] min-w-0" />
  </>
)
