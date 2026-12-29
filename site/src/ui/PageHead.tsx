import type { ReactNode } from 'react'
import { APP_PATHS } from '../layout/nav.ts'
import { appUrl, usePage, useSite } from '../site.ts'
import { Button } from './Button.tsx'
import { Heading } from './Heading.tsx'
import { cn } from './cn.ts'

// El encabezado y el cierre de las páginas interiores (spec 112; referencia/Funciones.dc.html y Preguntas.dc.html): el texto en
// una columna y, a su derecha (debajo en teléfono), los personajes asomando desde el borde de la sección.

interface ColumnsProps {
  figures?: ReactNode
  className: string
  children: ReactNode
}

function Columns({ figures, className, children }: ColumnsProps) {
  return (
    <div className="mx-auto grid max-w-[1360px] grid-cols-1 px-5 tab:grid-cols-[minmax(0,1fr)_auto] tab:gap-12 tab:px-10">
      <div className={cn('flex flex-col items-start pb-7 tab:pb-16', className)}>{children}</div>
      {figures && (
        <div aria-hidden="true" className="flex items-end justify-center gap-4 tab:justify-end">
          {figures}
        </div>
      )}
    </div>
  )
}

const TONES = {
  cyan: { section: 'bg-bright text-ink', title: 'text-ink', pill: 'border-ink text-ink hover:bg-hint' },
  ink: { section: 'tone-ink bg-ink text-surface', title: 'text-bright', pill: 'border-surface text-surface hover:bg-ink-soft' },
}

interface PageHeadProps {
  lead: ReactNode
  anchors?: Array<{ href: string; label: string }>
  figures?: ReactNode
  tone?: keyof typeof TONES
}

/** El H1 de la tabla de SEO, su línea de apoyo, las anclas de la página y los personajes. Comparte fondo con el encabezado. */
export function PageHead({ lead, anchors = [], figures, tone = 'cyan' }: PageHeadProps) {
  const { h1 } = usePage()
  const { section, title, pill } = TONES[tone]
  return (
    <div className={cn('overflow-hidden', section)}>
      <Columns figures={figures} className="gap-5 pt-7 tab:pt-11">
        <h1 className={cn('font-display text-[38px] leading-[1.02] tracking-[-0.005em] text-balance tab:text-[46px] web:text-[60px]', title)}>{h1}</h1>
        <p className="max-w-[640px] text-xl leading-normal font-medium">{lead}</p>
        {anchors.length > 0 && (
          <div className="flex flex-wrap gap-2.5 pt-1.5">
            {anchors.map((anchor) => (
              <a
                key={anchor.href}
                href={anchor.href}
                className={cn('inline-flex min-h-[46px] items-center rounded-[23px] border-2 px-[18px] text-base font-bold no-underline', pill)}
              >
                {anchor.label}
              </a>
            ))}
          </div>
        )}
      </Columns>
    </div>
  )
}

/** El cierre en cian de una interior: un título y «Crear cuenta gratis». */
export function PageClose({ title, figures }: { title: string; figures?: ReactNode }) {
  const { settings } = useSite()
  return (
    <section className="overflow-hidden bg-bright text-ink">
      <Columns figures={figures} className="gap-[22px] pt-[60px]">
        <Heading inner>{title}</Heading>
        <Button href={appUrl(settings, APP_PATHS.signup)}>Crear cuenta gratis</Button>
      </Columns>
    </section>
  )
}
