import type { ReactNode } from 'react'
import { cn } from './cn.ts'
import { INK_OUTLINE_STATES, INK_SOLID_STATES, LINK_STATES, OUTLINE_STATES, SOLID_STATES } from './states.ts'

export type ButtonVariant = 'solid' | 'outline' | 'link'

interface ButtonProps {
  href: string
  variant?: ButtonVariant
  /** Va sobre fondo tinta: el relleno pasa a cian y el borde a blanco. */
  onInk?: boolean
  /** Ocupa todo el ancho (el botón principal del teléfono). */
  block?: boolean
  className?: string
  children: ReactNode
}

const BIG = 'min-h-14 justify-center rounded-[28px] px-7 text-lg font-extrabold'

/** Cada variante sobre fondo claro o celeste y sobre tinta, con lo que muestra al pasar el cursor y al presionar (states.ts). */
const VARIANTS: Record<ButtonVariant, { light: string; ink: string }> = {
  solid: { light: cn(BIG, 'bg-ink text-surface', SOLID_STATES), ink: cn(BIG, 'bg-bright text-ink', INK_SOLID_STATES) },
  outline: { light: cn(BIG, 'border-2 border-ink text-ink', OUTLINE_STATES), ink: cn(BIG, 'border-2 border-surface text-surface', INK_OUTLINE_STATES) },
  // Los enlaces de texto («Ver cómo funciona»).
  link: {
    light: cn('min-h-12 text-lg font-extrabold text-ink underline', LINK_STATES),
    ink: cn('min-h-12 text-lg font-extrabold text-surface underline', LINK_STATES),
  },
}

/** Un enlace con aspecto de botón: siempre un `<a>` real (navega), de 44 px o más de alto. */
export function Button({ href, variant = 'solid', onInk = false, block = false, className, children }: ButtonProps) {
  return (
    <a href={href} className={cn('inline-flex items-center no-underline', VARIANTS[variant][onInk ? 'ink' : 'light'], block && 'w-full', className)}>
      {children}
    </a>
  )
}
