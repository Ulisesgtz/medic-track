import type { ReactNode } from 'react'
import { BOX } from './PageHead.tsx'
import { cn } from './cn.ts'

// Las piezas que comparten los cuerpos de las páginas interiores: su caja, las píldoras de enlaces y la tarjeta.

/** El cuerpo de una interior: fondo `canvas` y la caja del encabezado, con el espacio entre bloques. */
export function PageShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('bg-canvas pt-7 pb-14 web:pt-14 web:pb-24', className)}>
      <div className={cn(BOX, 'flex flex-col gap-7 web:gap-11')}>{children}</div>
    </div>
  )
}

/** Una tarjeta de contenido de las páginas interiores (borde fino, 20 px de esquina). */
export function Panel({ children, className, as: Tag = 'div', id }: { children: ReactNode; className?: string; as?: 'div' | 'article' | 'li'; id?: string }) {
  return (
    <Tag id={id} className={cn('rounded-[20px] border border-line bg-surface', className)}>
      {children}
    </Tag>
  )
}
