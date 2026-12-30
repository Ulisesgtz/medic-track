import { LOGO } from './logoShape'

interface LogoProps {
  /** Rendered square size in px. */
  size?: number
  /**
   * 'dark' = for surfaces that are dark in both themes (bright cyan tile), 'light' = for the surfaces of the theme (ink tile, cyan in
   * dark mode: `brand-tile` and `brand-half`). See specs/112-rediseno-sitio/research.md, R6.
   */
  variant?: 'dark' | 'light'
  className?: string
}

/**
 * The PediTrack mark: the capsule with a face (specs/112, contracts/logo.md), drawn from `logoShape.ts`. Two halves instead of a
 * `clipPath`, so two logos on one screen share no id. Used in the app header, the signup screen and the PWA icon (FR-005 of
 * specs/005-identidad-visual-front-end) — never inside screen content.
 */
export function Logo({ size = 32, variant = 'dark', className }: LogoProps) {
  const dark = variant === 'dark'

  return (
    <svg width={size} height={size} viewBox={LOGO.viewBox} role="img" aria-label="PediTrack" className={className}>
      <rect width={LOGO.tile.size} height={LOGO.tile.size} rx={LOGO.tile.radius} className={dark ? 'fill-bright' : 'fill-brand-tile'} />
      <g transform={LOGO.rotation}>
        <path d={LOGO.top} className="fill-white" />
        <path d={LOGO.bottom} className={dark ? 'fill-confirmed' : 'fill-brand-half'} />
        {LOGO.eyes.map((eye) => (
          <circle key={eye.cx} cx={eye.cx} cy={eye.cy} r={eye.r} className="fill-on-bright" />
        ))}
        <path d={LOGO.smile.d} strokeWidth={LOGO.smile.width} className="fill-none stroke-on-bright [stroke-linecap:round]" />
      </g>
    </svg>
  )
}
