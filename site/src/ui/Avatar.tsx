import { Peg } from './Peg.tsx'
import type { CharacterId } from './characters.ts'
import { cn } from './cn.ts'

// El retrato de un personaje en un recuadro cian: el dibujo es un poco más ancho que su caja y se ve de la cara para arriba.

const SIZES = {
  /** El círculo del teléfono de la portada. */
  round: { box: 'size-[50px] rounded-full', peg: 'w-14' },
  /** El aviso de las 14:00. */
  notice: { box: 'size-14 rounded-[17px]', peg: 'w-[63px]' },
  /** Las filas de «quién dio cada toma». */
  row: { box: 'size-[68px] rounded-[22px]', peg: 'w-[76px]' },
}

export function Avatar({ who, size }: { who: CharacterId; size: keyof typeof SIZES }) {
  const { box, peg } = SIZES[size]
  return (
    <span className={cn('flex flex-none items-start justify-center overflow-hidden bg-bright', box)}>
      <Peg who={who} className={cn('-mt-px flex-none', peg)} />
    </span>
  )
}
