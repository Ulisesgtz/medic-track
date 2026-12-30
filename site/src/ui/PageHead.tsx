import type { ReactNode } from 'react'
import { APP_PATHS } from '../layout/nav.ts'
import { appUrl, usePage, useSite } from '../site.ts'
import { Button } from './Button.tsx'
import { Heading } from './Heading.tsx'
import { cn } from './cn.ts'

// El encabezado y el cierre de las páginas interiores (spec 112; los mocks de referencia/): el texto en una columna y, a su
// derecha (debajo en teléfono), los personajes asomando desde el borde de la sección.

/** La caja de todas las páginas: la misma del encabezado, para que el contenido quede alineado con el logo. */
export const BOX = 'mx-auto max-w-[1360px] px-5 tab:px-10'

interface ColumnsProps {
  figures?: ReactNode
  className: string
  children: ReactNode
}

/** El texto y, a su derecha (debajo en teléfono), los personajes: la rejilla de los encabezados, los cierres y «Tus derechos». */
export function Columns({ figures, className, children }: ColumnsProps) {
  return (
    <div className={cn(BOX, 'grid grid-cols-1', !!figures && 'tab:grid-cols-[minmax(0,1fr)_auto] tab:gap-12')}>
      <div className={cn('flex min-w-0 flex-col items-start', className)}>{children}</div>
      {figures && (
        <div aria-hidden="true" className="flex min-w-0 items-end justify-center tab:justify-end">
          {figures}
        </div>
      )}
    </div>
  )
}

const TONES = {
  cyan: { section: 'bg-bright text-ink', title: 'text-ink', pill: 'border-ink text-ink hover:bg-hint', space: 'pb-7 tab:pb-16' },
  ink: { section: 'tone-ink bg-ink text-surface', title: 'text-bright', pill: 'border-surface text-surface hover:bg-ink-soft', space: 'pb-7 tab:pb-16' },
  light: { section: 'bg-hint text-ink', title: 'text-ink', pill: 'border-ink text-ink hover:bg-surface', space: 'pb-12' },
}

/** El texto de apoyo que viene de un documento: sus párrafos toman la medida y el color del encabezado. */
const LEAD_HTML = '[&_a]:text-inherit [&_p]:text-xl [&_p]:leading-normal [&_p]:font-medium [&_p]:text-inherit [&_strong]:text-inherit'

interface PageHeadProps {
  lead?: ReactNode
  /** El apoyo como HTML de un documento del repositorio (nunca de un visitante). */
  leadHtml?: string
  /** Lo que va antes del título («Todas las guías»). */
  back?: ReactNode
  /** La línea de datos bajo el título (fechas). */
  note?: ReactNode
  anchors?: Array<{ href: string; label: string }>
  anchorsLabel?: string
  figures?: ReactNode
  tone?: keyof typeof TONES
  /** El aire y la separación de la columna de texto, si el mock de la página pide otros. */
  spacing?: string
  /** Lo que sigue dentro de la misma franja de color (las tarjetas de Planes). */
  children?: ReactNode
}

/** El H1 de la tabla de SEO, su línea de apoyo, las anclas de la página y los personajes. Comparte fondo con el encabezado. */
export function PageHead({ lead, leadHtml, back, note, anchors = [], anchorsLabel, figures, tone = 'cyan', spacing, children }: PageHeadProps) {
  const { h1 } = usePage()
  const { section, title, pill, space } = TONES[tone]
  return (
    <div className={cn('overflow-hidden', section)}>
      <Columns figures={figures} className={spacing ?? cn('gap-5 pt-1.5 tab:pt-[22px]', space)}>
        {back}
        <h1
          className={cn(
            'font-display text-[38px] leading-[1.02] tracking-[-0.005em] text-balance tab:text-[46px] web:text-[60px]',
            !figures && 'max-w-[980px]',
            title,
          )}
        >
          {h1}
        </h1>
        {lead && <p className={cn('text-xl leading-normal font-medium', figures ? 'max-w-[640px]' : 'max-w-[760px]')}>{lead}</p>}
        {leadHtml && <div className={cn('max-w-[640px]', LEAD_HTML)} dangerouslySetInnerHTML={{ __html: leadHtml }} />}
        {note && <p className="text-lg font-semibold">{note}</p>}
        {anchors.length > 0 && (
          <nav aria-label={anchorsLabel} className="flex flex-wrap gap-2.5 pt-1.5">
            {anchors.map((anchor) => (
              <a
                key={anchor.href}
                href={anchor.href}
                className={cn('inline-flex min-h-[46px] items-center rounded-[23px] border-2 px-[18px] text-base font-bold no-underline', pill)}
              >
                {anchor.label}
              </a>
            ))}
          </nav>
        )}
      </Columns>
      {children}
    </div>
  )
}

/** El cierre en cian de una interior: un título y «Crear cuenta gratis». */
export function PageClose({ title, figures }: { title: string; figures?: ReactNode }) {
  const { settings } = useSite()
  return (
    <section className="overflow-hidden bg-bright text-ink">
      <Columns figures={figures} className="gap-[22px] pt-[60px] pb-7 tab:pb-16">
        <Heading size="inner">{title}</Heading>
        <Button href={appUrl(settings, APP_PATHS.signup)}>Crear cuenta gratis</Button>
      </Columns>
    </section>
  )
}
