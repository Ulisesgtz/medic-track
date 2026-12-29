import { FEATURE_GROUPS } from '../../content/features.ts'
import { Button } from '../ui/Button.tsx'
import { Heading } from '../ui/Heading.tsx'
import { PageShell, Panel } from '../ui/Page.tsx'
import { PageHead } from '../ui/PageHead.tsx'
import { Tag } from '../ui/Tag.tsx'
import { FEATURES_FIGURES } from '../ui/art/Figures.tsx'

// «Fu» de «Sitio publico - Paginas»: cuatro grupos (H2), cada función una tarjeta (H3) con su ancla y la etiqueta de plan en texto.
// Las píldoras de los grupos van en el encabezado y pasan de renglón.

export function Features() {
  return (
    <>
      <PageHead
        lead="Todo lo que puedes registrar y recibir en PediTrack, agrupado por tema."
        anchors={FEATURE_GROUPS.map((group) => ({ href: `#${group.id}`, label: group.title }))}
        anchorsLabel="Ir a una función"
        figures={FEATURES_FIGURES}
      />
      <PageShell>
        {FEATURE_GROUPS.map((group) => (
          <section key={group.id} id={group.id} aria-labelledby={`${group.id}-titulo`} className="flex scroll-mt-4 flex-col gap-6">
            <Heading size="inner" id={`${group.id}-titulo`}>
              {group.title}
            </Heading>
            <div className="grid grid-cols-1 gap-4 tab:grid-cols-2 web:grid-cols-3">
              {group.features.map((feature) => (
                <Panel key={feature.id} as="article" id={feature.id} className="flex flex-col gap-2.5 p-5">
                  <Tag filled={feature.plan !== 'Plan gratis'}>{feature.plan}</Tag>
                  <h3 className="text-[21px] leading-tight font-extrabold text-ink">{feature.title}</h3>
                  <p className="text-base leading-[1.6] text-pretty text-copy">{feature.text}</p>
                </Panel>
              ))}
            </div>
          </section>
        ))}
        <Panel className="flex flex-col items-stretch justify-between gap-5 p-6 web:flex-row web:items-center">
          <div className="flex flex-col gap-1.5">
            <Heading level={3} size="feature">
              ¿Qué incluye cada plan?
            </Heading>
            <p className="text-base leading-[1.6] text-pretty text-copy">Compara los dos planes en una tabla.</p>
          </div>
          <Button href="/planes" variant="outline">
            Ver planes y precios
          </Button>
        </Panel>
      </PageShell>
    </>
  )
}
