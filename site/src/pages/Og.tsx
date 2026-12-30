import { LogoMark, LogoName } from '../ui/Logo.tsx'
import { Peg } from '../ui/Peg.tsx'
import { Cover } from '../ui/art/blog.tsx'
import { CHARACTERS, type CharacterId } from '../ui/characters.ts'

// Las imágenes para compartir (spec 112, R14), de 1200×630. No son páginas del sitio: scripts/og.ts las dibuja y las fotografía en
// public/og/. Se leen en miniatura (unos 300 px): título grande, y texto y caras a 72 px o más de los bordes (la zona segura).

/** El nombre de 40 px de letra (ver logoShape.ts). */
const NAME_HEIGHT = 35.1

/** Lo que acompaña al título: la familia entera (inicio), dos personajes o la portada de una guía. */
export type OgArt = { kind: 'family' } | { kind: 'pegs'; who: CharacterId[]; eyes?: 'closed' } | { kind: 'cover'; slug: string }

export interface OgCardData {
  /** El archivo, sin carpeta ni extensión: `inicio`, `funciones`, `blog-organizar-recetas`. */
  name: string
  title: string
  /** La dirección que se lee en la imagen: `pedi-track.com/blog`. */
  url: string
  art: OgArt
}

const FAMILY: CharacterId[] = ['abuela', 'papa', 'mama', 'sofia', 'mateo', 'leo']
const FAMILY_WIDTH = 160
const PEG_WIDTH = 190
/** Lo que se hunde quien, con la boca en la zona segura, quedaría flotando sobre el borde (el bebé, en la familia). */
const TUCK = 16

/**
 * Cuántos px se hunde un personaje bajo el borde: su base redonda, o menos si así la boca saldría de la zona segura (los pequeños).
 * El lienzo de `Peg` mide 140 de ancho; la base, 50, y la boca termina en 85 (ver characters.ts).
 */
export function sinkFor(who: CharacterId, width: number): number {
  const scale = width / 140
  return Math.floor(Math.min(50 * scale, (CHARACTERS[who].body - 35) * scale - 72))
}

/** Los px que se alarga el cuerpo de quien no puede hundirse sin sacar la boca de la zona segura: así el borde lo corta igual. */
export function stretchFor(who: CharacterId, width: number): number {
  const sink = sinkFor(who, width)
  return sink > 0 ? 0 : TUCK - sink
}

function Pegs({ who, width, eyes }: { who: CharacterId[]; width: number; eyes?: 'closed' }) {
  return who.map((one) => {
    const stretch = stretchFor(one, width)
    return (
      <div key={one} className="flex-none" style={{ width, marginBottom: -(sinkFor(one, width) + stretch) }}>
        <Peg who={one} eyes={eyes} stretch={(stretch * 140) / width} className="w-full" />
      </div>
    )
  })
}

function Brand() {
  return (
    <div className="flex items-center gap-[18px] text-ink">
      <LogoMark size={72} />
      <LogoName height={NAME_HEIGHT} />
    </div>
  )
}

/** El diseño del inicio: fondo cian, el H1 de la portada y la familia asomando del borde de abajo. */
function OgHome({ title, url }: OgCardData) {
  return (
    <div role="img" aria-label="Imagen para compartir de la página de inicio" className="relative h-[630px] w-[1200px] overflow-hidden bg-bright font-sans text-ink">
      <div className="absolute top-[72px] right-[72px] left-[72px] flex items-center justify-between">
        <Brand />
        <span className="text-[28px] font-extrabold">{url}</span>
      </div>
      <div className="absolute top-[168px] left-[72px] flex w-[1056px] flex-col gap-3">
        <span className="font-display text-[72px] leading-[1.02] text-balance">{title}</span>
        <span className="text-[30px] leading-tight font-semibold">Bitácora médica de la familia. Gratis para 1 hijo.</span>
      </div>
      <div className="absolute inset-x-[72px] bottom-0 flex items-end justify-between">
        <Pegs who={FAMILY} width={FAMILY_WIDTH} />
      </div>
    </div>
  )
}

/** La plantilla del resto: fondo claro, el título y, a la derecha, dos personajes asomando o la portada de la guía. */
function OgTemplate({ title, url, art }: OgCardData) {
  return (
    <div role="img" aria-label="Imagen para compartir de una página interior" className="relative h-[630px] w-[1200px] overflow-hidden bg-hint font-sans text-ink">
      <div className="absolute top-[72px] left-[72px]">
        <Brand />
      </div>
      <div className={art.kind === 'cover' ? 'absolute top-[188px] left-[72px] w-[610px]' : 'absolute top-[196px] left-[72px] w-[650px]'}>
        <span className="block font-display text-[72px] leading-[1.06] text-balance">{title}</span>
      </div>
      <span className="absolute bottom-[72px] left-[72px] text-[26px] font-extrabold whitespace-nowrap text-action">{url}</span>
      {art.kind === 'cover' && (
        <div className="absolute right-[72px] bottom-[72px]">
          {/* La portada se amplía entera: en miniatura sus dibujos deben distinguirse. */}
          <Cover slug={art.slug} className="h-[336px] w-[304px] origin-bottom-right scale-125" />
        </div>
      )}
      {art.kind === 'pegs' && (
        <div className="absolute right-[56px] bottom-0 flex items-end">
          <Pegs who={art.who} width={PEG_WIDTH} eyes={art.eyes} />
        </div>
      )}
    </div>
  )
}

/** La imagen de una tarjeta: el diseño del inicio para la familia, la plantilla para las demás. */
export function OgCard({ card }: { card: OgCardData }) {
  return card.art.kind === 'family' ? <OgHome {...card} /> : <OgTemplate {...card} />
}
