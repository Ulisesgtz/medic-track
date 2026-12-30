import type { ReactNode } from 'react'
import { FEATURE_GROUPS, type Feature, type FeatureGroup } from '../../content/features.ts'
import { Button } from '../ui/Button.tsx'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageHead } from '../ui/PageHead.tsx'
import { Tag } from '../ui/Tag.tsx'
import { DayDoses, HeightWall, HomeIcons, SharedFamily } from '../ui/art/FeatureArt.tsx'
import { FEATURES_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'

// Funciones (mock `Funciones` de la spec 112): cuatro grupos (H2) a todo el ancho, cada uno con su fondo y su dibujo, y sus
// funciones en filas (H3) con su ancla y la etiqueta de plan en texto. En teléfono la etiqueta va arriba del título.

/** El fondo, el filete de las filas y el dibujo de cada grupo (por su `id` en `content/features.ts`). */
const LOOKS: Record<string, { background: string; rule: string; art: ReactNode }> = {
  'grupo-consultas': { background: 'bg-surface', rule: 'border-hint-border', art: <DayDoses /> },
  'grupo-hijo': { background: 'bg-hint', rule: 'border-hint-border', art: <HeightWall /> },
  'grupo-familia': { background: 'bg-confirmed-soft', rule: 'border-line-mint', art: <SharedFamily /> },
  'grupo-siempre': { background: 'bg-surface', rule: 'border-hint-border', art: <HomeIcons /> },
}

function Row({ feature, rule }: { feature: Feature; rule: string }) {
  return (
    <li className={cn('border-b-2', rule)}>
      <article id={feature.id} className="flex scroll-mt-4 flex-col-reverse gap-2.5 py-[18px] tab:flex-row tab:justify-between tab:gap-5 tab:py-[22px]">
        <div className="flex min-w-0 flex-col gap-[5px]">
          <h3 className="text-[21px] leading-tight font-extrabold [overflow-wrap:anywhere]">{feature.title}</h3>
          <p className="max-w-[520px] text-[17px] leading-normal text-copy">{feature.text}</p>
        </div>
        <Tag filled={feature.plan !== 'Plan gratis'}>{feature.plan}</Tag>
      </article>
    </li>
  )
}

function Group({ group }: { group: FeatureGroup }) {
  const { background, rule, art } = LOOKS[group.id]
  const title = `${group.id}-titulo`
  return (
    <section id={group.id} aria-labelledby={title} className={background}>
      <div className={cn(BOX, 'grid grid-cols-1 items-start gap-[30px] py-[52px] tab:grid-cols-[300px_minmax(0,1fr)] tab:gap-10 tab:py-24 web:grid-cols-[420px_minmax(0,1fr)] web:gap-[72px]')}>
        <div className="flex min-w-0 flex-col gap-7">
          <Heading size="inner" id={title}>
            {group.title}
          </Heading>
          {art}
        </div>
        <ul>
          {group.features.map((feature) => (
            <Row key={feature.id} feature={feature} rule={rule} />
          ))}
        </ul>
      </div>
    </section>
  )
}

export function Features() {
  return (
    <>
      <PageHead
        lead="Todo lo que puedes registrar y recibir en PediTrack, agrupado por tema."
        anchors={FEATURE_GROUPS.map((group) => ({ href: `#${group.id}`, label: group.title }))}
        anchorsLabel="Ir a una función"
        figures={FEATURES_FIGURES}
      />
      {FEATURE_GROUPS.map((group) => (
        <Group key={group.id} group={group} />
      ))}
      <section className={cn(BOX, 'pb-[90px]')}>
        <div className="flex flex-wrap items-center justify-between gap-5 rounded-[40px] bg-hint px-9 py-[34px]">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Heading size="feature">¿Qué incluye cada plan?</Heading>
            <p className="text-lg text-copy">Compara los dos planes en una tabla.</p>
          </div>
          <Button href="/planes">Ver planes y precios</Button>
        </div>
      </section>
    </>
  )
}
