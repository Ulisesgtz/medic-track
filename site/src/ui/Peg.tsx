import { cn } from './cn.ts'
import { CHARACTERS, type Character, type CharacterId } from './characters.ts'

interface PegProps {
  who: CharacterId
  eyes?: 'open' | 'closed'
  /** El ancho (y si encoge o los márgenes con que asoma); el alto sale de las proporciones de cada quien. */
  className?: string
  /** Unidades del lienzo que se alarga el cuerpo, sin mover la cara (las imágenes para compartir). */
  stretch?: number
}

const LINE = 'fill-none stroke-ink [stroke-linecap:round]'

function Hair({ character }: { character: Character }) {
  if (!character.curl) return <path d={character.hairShape} className={character.hair} />
  // El rizo del bebé: el mismo color del pelo, como línea.
  return <path d={character.hairShape} strokeWidth="6" className="fill-none stroke-hair-1 [stroke-linecap:round]" />
}

function Eyes({ closed }: { closed: boolean }) {
  if (closed) return <path d="M28 64q7 7 14 0M58 64q7 7 14 0" strokeWidth="3.6" className={LINE} />
  return (
    <>
      <circle cx="35" cy="66" r="4.6" className="fill-ink" />
      <circle cx="65" cy="66" r="4.6" className="fill-ink" />
    </>
  )
}

/** Lo que va sobre los ojos: la boca (o el bigote, que la tapa) y los lentes. */
function Features({ character }: { character: Character }) {
  if (character.extra === 'mustache') return <path d="M36 77q7-7 14-1 7-6 14 1-7 5-14 2-7 3-14-2z" className={character.hair} />
  return (
    <>
      {character.extra === 'glasses' && (
        <g strokeWidth="3" className="fill-none stroke-ink">
          <circle cx="35" cy="66" r="11" />
          <circle cx="65" cy="66" r="11" />
          <path d="M46 66h8" />
        </g>
      )}
      <path d="M41 76q9 8 18 0" strokeWidth="3.6" className={LINE} />
    </>
  )
}

/** Un personaje de cuerpo de cápsula. Siempre es adorno: lo que haya que decir va en el texto de al lado. */
export function Peg({ who, eyes = 'open', className, stretch = 0 }: PegProps) {
  const character = CHARACTERS[who]
  return (
    <svg viewBox={`-20 -24 140 ${character.height + stretch}`} aria-hidden="true" className={cn('block h-auto', className)}>
      <g data-figure={who}>
        {character.buns?.map((bun) => (
          <circle key={bun.cx} cx={bun.cx} cy={bun.cy} r={bun.r} className={character.hair} />
        ))}
        <path data-face d="M0 92V50a50 50 0 0 1 100 0v42z" className={character.skin} />
        <path d={`M0 92h100V${character.body + stretch}a50 50 0 0 1-100 0z`} className={character.clothes} />
        <rect x="0" y="88" width="100" height="7" className="fill-surface" />
        <Hair character={character} />
        <Eyes closed={eyes === 'closed'} />
        <Features character={character} />
      </g>
    </svg>
  )
}
