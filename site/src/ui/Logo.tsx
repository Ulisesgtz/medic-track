import { cn } from './cn.ts'
import { LOGO, WORDMARK } from './logoShape.ts'

interface LogoMarkProps {
  size?: number
  /** Sobre fondo tinta (el pie y «Privacidad»): placa cian con la mitad verde. */
  onDark?: boolean
  className?: string
}

/**
 * La cápsula con cara. Se dibuja con dos mitades en vez de un `clipPath`: un `id` repetido en la misma página (el encabezado, el
 * pie y los dibujos) rompería el recorte.
 */
export function LogoMark({ size = 44, onDark = false, className }: LogoMarkProps) {
  return (
    <svg width={size} height={size} viewBox={LOGO.viewBox} aria-hidden="true" className={cn('shrink-0', className)}>
      <rect width={LOGO.tile.size} height={LOGO.tile.size} rx={LOGO.tile.radius} className={onDark ? 'fill-bright' : 'fill-brand-tile'} />
      <g transform={LOGO.rotation}>
        <path d={LOGO.top} className="fill-surface" />
        <path d={LOGO.bottom} className={onDark ? 'fill-confirmed' : 'fill-brand-half'} />
        {LOGO.eyes.map((eye) => (
          <circle key={eye.cx} cx={eye.cx} cy={eye.cy} r={eye.r} className="fill-on-bright" />
        ))}
        <path d={LOGO.smile.d} strokeWidth={LOGO.smile.width} className="fill-none stroke-on-bright [stroke-linecap:round]" />
      </g>
    </svg>
  )
}

/** Las medidas del mock: símbolo y alto del nombre (26 y 24 px de letra; ver logoShape.ts). */
const SIZES = { header: { mark: 44, name: 22.83 }, footer: { mark: 40, name: 21.07 } }

/** El nombre como trazo, del color del texto que lo contiene. El alto sale de `logoShape.ts` (letra × 0.878). */
export function LogoName({ height }: { height: number }) {
  return (
    <svg height={height} viewBox={WORDMARK.viewBox} aria-hidden="true" className="shrink-0 fill-current">
      <path d={WORDMARK.d} />
    </svg>
  )
}

interface LogoProps {
  href: string
  onDark?: boolean
  /** El tamaño del pie; por omisión, el del encabezado. */
  footer?: boolean
  className?: string
}

/** El logo con su nombre, enlazado a una página: se anuncia «PediTrack» una sola vez. */
export function Logo({ href, onDark = false, footer = false, className }: LogoProps) {
  const size = footer ? SIZES.footer : SIZES.header
  return (
    <a href={href} aria-label="PediTrack" className={cn('inline-flex min-h-12 items-center gap-[11px] no-underline', onDark ? 'text-surface' : 'text-ink', className)}>
      <LogoMark size={size.mark} onDark={onDark} />
      <LogoName height={size.name} />
    </a>
  )
}
