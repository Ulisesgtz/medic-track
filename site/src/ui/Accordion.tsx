import type { ReactNode } from 'react'

/** Una pregunta que se abre: `<details>` nativo, con la flecha del navegador (como el mock). */
export function Accordion({ question, open = false, id, children }: { question: string; open?: boolean; id?: string; children: ReactNode }) {
  return (
    <details id={id} open={open} className="border-b-2 border-hint-border">
      <summary className="min-h-16 cursor-pointer py-[18px] text-xl leading-[1.35] font-extrabold text-ink">{question}</summary>
      <div className="max-w-[680px] pb-[22px] text-lg leading-[1.55] text-copy">{children}</div>
    </details>
  )
}
