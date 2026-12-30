import { cn } from '../cn.ts'

// La receta escrita a mano del mock: la usan la portada y el encabezado de una guía. Es un dibujo, no datos de nadie.

const HANDWRITING = [
  'M20 102c6-14 10-14 10 0 4-10 9-10 9 0 5-9 9-9 10 0 6-12 12-8 9 0 8-14 10-20 12-20-3 10-5 20 1 20 7-1 8-10 12-10 4 1-2 10 4 10 6-2 8-11 12-10 2 4-2 10 5 10',
  'M20 132c5-9 10-9 11 0 7-9 9-9 12-1 7-10 12-7 10 1 8 1 8-9 14-9 3 3-3 9 4 9M92 132c4-12 12-14 11-5-2 7-8 9-10 14 6-2 12-4 18-3M126 130c5-8 11-9 11 0 5-8 9-8 11 0',
  'M20 162c8-11 10-10 11 0 6-9 11-9 10 0 9-15 13-20 14-19-4 10-6 19 0 19 6-1 7-9 13-9M88 162c4-9 9-9 11 0 7-10 10-8 12 0',
]

interface PaperProps {
  width: number
  className?: string
  fill?: string
  /** Con nombre es una imagen; sin él, adorno. */
  label?: string
}

export function Paper({ width, className, fill = 'fill-surface', label }: PaperProps) {
  return (
    <svg
      width={width}
      viewBox="0 0 200 230"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('h-auto flex-none', className)}
    >
      <rect width="200" height="230" rx="10" className={fill} />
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
  )
}
