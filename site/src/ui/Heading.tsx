import type { ReactNode } from 'react'
import { cn } from './cn.ts'

interface HeadingProps {
  level?: 2 | 3
  /** La medida de las páginas interiores (contracts/sitio.md, «Títulos»); por omisión, la de la portada. */
  inner?: boolean
  id?: string
  className?: string
  children: ReactNode
}

const H2 = 'leading-[1.04] tracking-[-0.005em] text-balance'

/** Un título con la letra de títulos. El color lo pone la sección (tinta por omisión). */
export function Heading({ level = 2, inner = false, id, className, children }: HeadingProps) {
  const Tag = level === 2 ? 'h2' : 'h3'
  const size = inner ? 'text-[36px] tab:text-[42px] web:text-[52px]' : 'text-[38px] tab:text-[46px] web:text-[58px]'
  return (
    <Tag id={id} className={cn('font-display', level === 2 ? cn(H2, size) : 'text-[28px] leading-[1.1]', className)}>
      {children}
    </Tag>
  )
}
