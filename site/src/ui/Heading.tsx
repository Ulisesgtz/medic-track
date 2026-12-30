import type { ReactNode } from 'react'
import { cn } from './cn.ts'

const BIG = 'tracking-[-0.005em] leading-[1.04] text-balance'

/** Las medidas de los títulos, tomadas de los mocks (spec 112): teléfono, desde `tab:` y desde `web:`. */
const SIZES = {
  /** H2 de la portada. */
  home: cn(BIG, 'text-[38px] tab:text-[46px] web:text-[58px]'),
  /** `.h2` de las interiores. */
  inner: cn(BIG, 'text-[36px] tab:text-[42px] web:text-[52px]'),
  /** `.h3g`: los temas de Preguntas. */
  group: 'text-[28px] leading-[1.08] tab:text-[34px]',
  /** H3 de la portada. */
  step: 'text-[28px] leading-[1.1]',
  /** El nombre de cada plan. */
  card: 'text-[34px] leading-none',
  /** El recuadro que invita a ver los planes y la guía destacada del blog. */
  feature: 'text-[32px] leading-[1.1]',
  /** Los pasos de instalar. */
  install: 'text-[26px] leading-[1.1]',
  /** `.h4g`: las secciones de los documentos legales. */
  legal: 'text-[22px] leading-[1.15] tab:text-[26px]',
  /** La guía destacada y las demás del blog. */
  featured: 'text-[34px] leading-[1.08] text-balance tab:text-[46px]',
  guide: 'text-[30px] leading-[1.08] text-balance',
}

interface HeadingProps {
  level?: 2 | 3
  /** Por omisión, la medida de la portada según el nivel. */
  size?: keyof typeof SIZES
  id?: string
  className?: string
  children: ReactNode
}

/** Un título con la letra de títulos. El color lo pone la sección (tinta por omisión). */
export function Heading({ level = 2, size = level === 2 ? 'home' : 'step', id, className, children }: HeadingProps) {
  const Tag = level === 2 ? 'h2' : 'h3'
  return (
    <Tag id={id} className={cn('font-display', SIZES[size], className)}>
      {children}
    </Tag>
  )
}
