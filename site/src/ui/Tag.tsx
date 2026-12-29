import type { ReactNode } from 'react'
import { cn } from './cn.ts'

/** La etiqueta de plan: «Plan gratis» con borde y «Plan completo» rellena. Se distinguen por el texto, no solo por el color. */
export function Tag({ filled = false, children }: { filled?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'flex-none self-start rounded-2xl border-2 border-ink px-[13px] py-1.5 text-sm font-extrabold whitespace-nowrap',
        filled ? 'bg-ink text-surface' : 'bg-transparent text-ink',
      )}
    >
      {children}
    </span>
  )
}
