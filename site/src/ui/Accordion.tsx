import type { ReactNode } from 'react'
import { cn } from './cn.ts'

interface AccordionProps {
  question: string
  open?: boolean
  id?: string
  /** La medida de las interiores (62 px de alto); la portada usa 64. */
  compact?: boolean
  children: ReactNode
}

/** Una pregunta que se abre: `<details>` nativo, con la flecha del navegador (como el mock). */
export function Accordion({ question, open = false, id, compact = false, children }: AccordionProps) {
  return (
    <details id={id} open={open} className="border-b-2 border-hint-border">
      <summary className={cn(compact ? 'min-h-[62px] py-[17px]' : 'min-h-16 py-[18px]', 'cursor-pointer text-xl leading-[1.35] font-extrabold text-ink')}>{question}</summary>
      <div className="max-w-[680px] pb-[22px] text-lg leading-[1.55] text-copy">{children}</div>
    </details>
  )
}
