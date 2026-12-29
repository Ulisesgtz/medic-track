import type { ComponentType } from 'react'
import type { BlogArticle } from '../content/blog.ts'
import { formatLongDate } from '../content/legal.ts'
import { Button } from '../ui/Button.tsx'
import { Heading } from '../ui/Heading.tsx'
import { PageShell, Panel } from '../ui/Page.tsx'
import { BOX, PageHead } from '../ui/PageHead.tsx'
import { Tag } from '../ui/Tag.tsx'
import { ARTICLE_FIGURES, BLOG_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'
import { VaccineCardScreen, PrescriptionScreen, DosesScreen } from '../ui/screens/screens.tsx'

// «Bl» (listado) y «Ar» (artículo) de «Sitio publico - Paginas». Las guías son de organización: nunca consejos médicos (Principio I).
// Solo existen con artículos `ready: true` (build.ts): sin ninguno no hay /blog ni enlaces a él.

/** La pantalla de la app que ilustra cada guía (las tres primeras del diseño); las demás llevan solo el fondo celeste. */
const COVERS: Record<string, ComponentType> = {
  'organizar-recetas-hijos': PrescriptionScreen,
  'no-olvidar-tomas-antibiotico': DosesScreen,
  'que-llevar-consulta-pediatra': VaccineCardScreen,
}

/** La portada de una guía: la captura dibujada al 80 %, recortada. `size` fija su alto en cada diseño. */
export function Cover({ article, className }: { article: Pick<BlogArticle, 'slug' | 'title'>; className: string }) {
  const Screen = COVERS[article.slug]
  return (
    <div role="img" aria-label={`Ilustración de la guía: ${article.title}`} className={cn('relative flex flex-none justify-center overflow-hidden bg-hint', className)}>
      {Screen && (
        <div className="mt-6 origin-top scale-[.8]">
          <Screen />
        </div>
      )}
    </div>
  )
}

const CARD_FOCUS = 'has-[h2_a:focus-visible]:outline-4 has-[h2_a:focus-visible]:outline-offset-[3px] has-[h2_a:focus-visible]:outline-ink'

export const minutesLabel = (article: Pick<BlogArticle, 'readMinutes'>) => `${article.readMinutes} min de lectura`

function GuideCard({ article, featured }: { article: BlogArticle; featured: boolean }) {
  return (
    <Panel as="article" className={cn('relative flex flex-col overflow-hidden', CARD_FOCUS, featured && 'web:flex-row')}>
      <Cover article={article} className={cn('h-[190px]', featured ? 'web:h-[320px] web:w-[520px]' : 'web:h-[220px]')} />
      <div className="flex flex-col justify-center gap-2.5 p-5 web:p-7">
        <Tag>Guía</Tag>
        <Heading size={featured ? 'featured' : 'guide'}>
          {/* El enlace del título cubre la tarjeta (zona de toque de sobra); el foco se ve en la tarjeta. */}
          <a href={`/blog/${article.slug}`} className="text-ink no-underline after:absolute after:inset-0 focus-visible:outline-none">
            {article.title.replace(/ \| PediTrack$/, '')}
          </a>
        </Heading>
        <p className="text-base leading-[1.6] text-pretty text-copy">{article.description}</p>
        <span className="text-sm font-semibold text-muted">{minutesLabel(article)}</span>
        <Button href={`/blog/${article.slug}`} variant="link" className="relative self-start">
          Leer la guía →
        </Button>
      </div>
    </Panel>
  )
}

export function Blog({ articles }: { articles: BlogArticle[] }) {
  const [first, ...rest] = articles
  return (
    <>
      <PageHead
        lead="Guías de organización para mamás y papás. No son consejos médicos: para cualquier duda de salud, consulta a tu médico."
        figures={BLOG_FIGURES}
      />
      <PageShell>
        {first && <GuideCard article={first} featured />}
        {rest.length > 0 && (
          <div className="grid grid-cols-1 gap-5 web:grid-cols-2">
            {rest.map((article) => (
              <GuideCard key={article.slug} article={article} featured={false} />
            ))}
          </div>
        )}
      </PageShell>
    </>
  )
}

export const ARTICLE_NOTICE =
  'Esta guía habla de organización, no de salud. PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico.'

export function ArticlePage({ article, others }: { article: BlogArticle; others: BlogArticle[] }) {
  return (
    <>
      <PageHead
        back={
          <a href="/blog" className="inline-flex min-h-11 items-center text-[17px] font-extrabold text-ink underline underline-offset-[5px]">
            Todas las guías
          </a>
        }
        note={
          <>
            Por el equipo de PediTrack · <time dateTime={article.datePublished}>{formatLongDate(article.datePublished)}</time> ·{' '}
            {minutesLabel(article)}
          </>
        }
        figures={ARTICLE_FIGURES}
      />
      <div className="bg-canvas pt-7 pb-14 web:pt-14 web:pb-24">
        <div className={cn(BOX, 'grid grid-cols-1 items-start web:grid-cols-[1fr_300px] web:gap-16')}>
          <article className="flex max-w-[720px] flex-col gap-6 web:gap-8">
            {article.introHtml && (
              <div className="flex flex-col gap-3" dangerouslySetInnerHTML={{ __html: article.introHtml }} />
            )}
            <div role="note" className="rounded-[14px] border border-hint-border bg-hint px-[18px] py-4 text-[15px] leading-[1.5] font-semibold text-ink">
              {ARTICLE_NOTICE}
            </div>
            {article.sections.map((section) => (
              <section key={section.id} id={section.id} className="flex scroll-mt-4 flex-col gap-2.5">
                <Heading size="group">{section.title}</Heading>
                <div className="flex flex-col gap-2.5" dangerouslySetInnerHTML={{ __html: section.html }} />
              </section>
            ))}
            <Panel className="flex flex-col gap-3 bg-canvas p-6">
              <Heading level={3} size="guide">
                Prueba PediTrack con tu primer hijo
              </Heading>
              <p className="text-base leading-[1.6] text-pretty text-copy">El plan gratis incluye consultas con receta, recordatorios y cartilla para 1 hijo.</p>
              <Button href="/planes" variant="outline" className="self-start">
                Ver planes
              </Button>
            </Panel>
            <div className="flex flex-col gap-0.5">
              {others.length > 0 && (
                <>
                  <span className="text-[19px] font-extrabold text-ink">Sigue leyendo</span>
                  {others.map((other) => (
                    <a key={other.slug} href={`/blog/${other.slug}`} className="flex min-h-12 items-center text-[17px] font-extrabold text-action no-underline">
                      {other.title.replace(/ \| PediTrack$/, '')} →
                    </a>
                  ))}
                </>
              )}
              <Button href="/funciones" variant="link">
                Funciones de PediTrack →
              </Button>
            </div>
          </article>
          <nav
            aria-label="Contenido"
            className="hidden self-start web:sticky web:top-4 web:flex web:flex-col web:gap-0.5 web:rounded-[20px] web:border web:border-line web:bg-surface web:p-4"
          >
            <span className="pb-2 text-[19px] font-extrabold text-ink">En esta guía</span>
            {article.sections.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="flex min-h-11 items-center text-[15px] font-bold text-action no-underline">
                {section.title}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </>
  )
}
