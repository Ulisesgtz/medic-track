import type { ReactNode } from 'react'
import { readPrivacy, type Point, type PrivacyContent } from '../content/privacy.ts'
import { readLegalStatus, updatedLine } from '../content/legal.ts'
import { useSite } from '../site.ts'
import { Heading } from '../ui/Heading.tsx'
import { BOX, Columns, PageHead } from '../ui/PageHead.tsx'
import { PRIVACY_FIGURES, RIGHTS_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'

// «Privacidad y seguridad» (spec 112; referencia/Privacidad*): las promesas como listas con adorno, los proveedores en una tabla y «Tus
// derechos» con el correo como botón. El texto sale de legal/privacidad-y-seguridad.md (src/content/privacy.ts); la nota de borrador
// solo se muestra fuera de producción.

const ICONS = {
  check: (
    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" className="-mt-px flex-none">
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="3" className="fill-none stroke-confirmed [stroke-linecap:round] [stroke-linejoin:round]" />
    </svg>
  ),
  cross: (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" className="mt-px flex-none">
      <path d="M6 6l12 12M18 6L6 18" strokeWidth="3.4" className="stroke-ink [stroke-linecap:round]" />
    </svg>
  ),
}

/** El HTML de un documento del repositorio (nunca de un visitante). */
function Html({ as: Tag = 'p', html, className }: { as?: 'p' | 'div' | 'span'; html: string; className: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

function Section({ id, tone, children }: { id: string; tone: string; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-4', tone)}>
      <div className={cn(BOX, 'flex flex-col gap-[30px] py-[52px] tab:gap-[42px] tab:py-24')}>{children}</div>
    </section>
  )
}

interface PointsProps {
  points: Point[]
  icon: keyof typeof ICONS
  /** Sobre cian el texto y los enlaces van en tinta: el color de enlace no alcanza el contraste. */
  onBright?: boolean
}

function Points({ points, icon, onBright = false }: PointsProps) {
  return (
    <ul className="grid grid-cols-1 gap-[26px] tab:grid-cols-2 tab:gap-x-14 tab:gap-y-[34px]">
      {points.map((point) => (
        <li key={point.title} className="flex gap-4">
          {ICONS[icon]}
          <div className="flex min-w-0 flex-col gap-[5px] wrap-anywhere">
            <h3 className="text-[21px] leading-tight font-extrabold text-ink">{point.title}</h3>
            {point.html && (
              <Html html={point.html} className={cn('text-[17px] leading-normal', onBright ? 'text-ink [&_a]:text-ink [&_strong]:text-ink' : 'text-copy')} />
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

const PARAGRAPH = 'text-lg leading-[1.55] text-copy [&_a]:font-extrabold [&_a]:underline-offset-4'
const HEAD_CELL = 'border-b-[3px] border-ink pb-3.5 text-left text-lg font-extrabold tab:text-[17px]'
const CELL = 'border-b-2 border-hint-border py-4 text-left align-top text-[15px] wrap-anywhere tab:text-lg'

function Providers({ providers }: { providers: PrivacyContent['providers'] }) {
  return (
    <div className="grid grid-cols-1 items-start gap-7 tab:grid-cols-2 tab:gap-10 web:gap-[72px]">
      <div className="flex min-w-0 flex-col gap-[18px] wrap-anywhere">
        {[...providers.before, ...providers.after].map((html) => (
          <Html key={html} html={html} className={PARAGRAPH} />
        ))}
      </div>
      <table className="w-full table-fixed border-separate border-spacing-0 text-ink">
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD_CELL, 'w-[36%] pr-1 tab:pr-4')}>
              Quién
            </th>
            <th scope="col" className={cn(HEAD_CELL, 'w-[64%] pl-2 tab:pl-0')}>
              Para qué
            </th>
          </tr>
        </thead>
        <tbody>
          {providers.rows.map(([who, why]) => (
            <tr key={who}>
              <th scope="row" className={cn(CELL, 'pr-1 leading-[1.35] font-extrabold tab:pr-4')}>
                <Html as="span" html={who} className="" />
              </th>
              <td className={cn(CELL, 'pl-2 leading-[1.45] tab:pl-0')}>
                <Html as="span" html={why} className="" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Privacy() {
  const { production } = useSite()
  const content = readPrivacy()
  const { titles, rights } = content
  return (
    <>
      <PageHead tone="ink" leadHtml={content.introHtml} note={updatedLine(readLegalStatus())} figures={PRIVACY_FIGURES} />
      <article>
        <Section id={titles.does.id} tone="bg-surface">
          {!production && (
            <div role="note" className="rounded-[28px] bg-pending-soft px-[26px] py-5 text-[17px] leading-normal font-semibold text-ink">
              Borrador para revisión legal: un abogado debe revisarlo antes de publicarse. Lo que va entre corchetes lo completa PediTrack.
            </div>
          )}
          <Heading size="inner">{titles.does.title}</Heading>
          <Points points={content.does} icon="check" />
        </Section>
        <Section id={titles.never.id} tone="bg-bright">
          <Heading size="inner">{titles.never.title}</Heading>
          <Points points={content.never} icon="cross" onBright />
        </Section>
        <Section id={titles.protects.id} tone="bg-hint">
          <Heading size="inner">{titles.protects.title}</Heading>
          <Points points={content.protects} icon="check" />
        </Section>
        <Section id={titles.providers.id} tone="bg-surface">
          <Heading size="inner">{titles.providers.title}</Heading>
          <Providers providers={content.providers} />
        </Section>
        <section id={titles.rights.id} className="scroll-mt-4 overflow-hidden bg-confirmed-soft pt-[70px] text-ink">
          <Columns figures={RIGHTS_FIGURES} className="gap-[18px] pb-7 tab:pb-16">
            <Heading size="inner">{titles.rights.title}</Heading>
            <Html html={rights.html} className="max-w-[680px] text-xl leading-normal wrap-anywhere" />
            <a
              href={`mailto:${rights.email}`}
              className="inline-flex min-h-14 max-w-full items-center justify-center rounded-[28px] bg-ink px-7 text-lg font-extrabold wrap-anywhere text-surface no-underline"
            >
              {rights.email}
            </a>
          </Columns>
        </section>
      </article>
    </>
  )
}
