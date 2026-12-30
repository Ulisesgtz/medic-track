import type { BlogArticle } from '../content/blog.ts'
import { formatLongDate, formatShortDate } from '../content/legal.ts'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageClose, PageHead } from '../ui/PageHead.tsx'
import { Cover } from '../ui/art/blog.tsx'
import { ARTICLE_FIGURES, BLOG_FIGURES, CLOSE_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'

// El listado y el artículo (spec 112; referencia/Blog* y Articulo*). Las guías son de organización: nunca consejos médicos (Principio I).
// Solo existen con artículos `ready: true` (build.ts): sin ninguno no hay /blog ni enlaces a él.

const CARD_FOCUS = 'rounded-[40px] has-[a:focus-visible]:outline-4 has-[a:focus-visible]:outline-offset-[6px] has-[a:focus-visible]:outline-action'

const shortTitle = (article: BlogArticle) => article.title.replace(/ \| PediTrack$/, '')

export const minutesLabel = (article: Pick<BlogArticle, 'readMinutes'>) => `${article.readMinutes} min de lectura`

/**
 * `featured`: la más reciente, portada grande y texto al lado. `wide`: la que queda sola en la rejilla, a lo ancho para no dejar un
 * hueco. `stacked`: las de la rejilla.
 */
type Layout = 'featured' | 'wide' | 'stacked'

const LAYOUTS: Record<Layout, { card: string; cover: string }> = {
  featured: { card: 'grid grid-cols-1 items-center gap-7 tab:grid-cols-2 tab:gap-10 web:gap-[72px]', cover: 'h-[380px]' },
  wide: { card: 'grid grid-cols-1 items-center gap-[22px] tab:col-span-2 tab:grid-cols-2 tab:gap-8', cover: 'h-[280px]' },
  stacked: { card: 'flex flex-col gap-[22px]', cover: 'h-[280px]' },
}

function GuideCard({ article, layout, level = 2 }: { article: BlogArticle; layout: Layout; level?: 2 | 3 }) {
  const { card, cover } = LAYOUTS[layout]
  return (
    <article className={cn('relative min-w-0', card, CARD_FOCUS)}>
      <Cover slug={article.slug} className={cover} />
      <div className="flex min-w-0 flex-col items-start gap-3.5 wrap-anywhere">
        <Heading level={level} size={layout === 'featured' ? 'featured' : 'guide'}>
          {/* El enlace del título cubre la tarjeta (zona de toque de sobra); el foco se ve en la tarjeta. */}
          <a href={`/blog/${article.slug}`} className="text-ink no-underline after:absolute after:inset-0 focus-visible:outline-none">
            {shortTitle(article)}
          </a>
        </Heading>
        <p className="text-lg leading-normal text-pretty text-copy">{article.description}</p>
        <time dateTime={article.datePublished} className="text-base font-semibold text-copy">
          {formatShortDate(article.datePublished)}
        </time>
      </div>
    </article>
  )
}

/** Las que no van destacadas: dos por renglón. */
function GuideGrid({ articles, level }: { articles: BlogArticle[]; level: 2 | 3 }) {
  if (articles.length === 0) return null
  return (
    <div data-grid={articles.length} className="grid grid-cols-1 gap-x-8 gap-y-12 tab:grid-cols-2">
      {articles.map((article) => (
        <GuideCard key={article.slug} article={article} layout={articles.length === 1 ? 'wide' : 'stacked'} level={level} />
      ))}
    </div>
  )
}

const CLOSE = <PageClose title="Prueba PediTrack con tu primer hijo" figures={CLOSE_FIGURES} />

export function Blog({ articles }: { articles: BlogArticle[] }) {
  const [first, ...rest] = articles
  return (
    <>
      <PageHead
        lead="Guías de organización para mamás y papás. No son consejos médicos: para cualquier duda de salud, consulta a tu médico."
        figures={BLOG_FIGURES}
      />
      <div className={cn(BOX, 'flex flex-col gap-[30px] py-[52px] tab:gap-[72px] tab:py-24')}>
        {first && <GuideCard article={first} layout="featured" />}
        <GuideGrid articles={rest} level={2} />
      </div>
      {CLOSE}
    </>
  )
}

export const ARTICLE_NOTICE =
  'Esta guía habla de organización, no de salud. PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico.'

/** El HTML de un artículo del repositorio (nunca de un visitante). */
function Html({ html, className }: { html: string; className: string }) {
  return <div className={cn('flex flex-col wrap-anywhere', className)} dangerouslySetInnerHTML={{ __html: html }} />
}

function ArticleIndex({ article }: { article: BlogArticle }) {
  return (
    <nav aria-label="En esta guía" className="flex min-w-0 flex-col items-start wrap-anywhere">
      <span className="mb-2 text-[19px] font-extrabold text-ink">En esta guía</span>
      {article.sections.map((section) => (
        <a key={section.id} href={`#${section.id}`} className="flex min-h-11 items-center py-2 text-[17px] leading-[1.35] font-semibold text-action underline underline-offset-4">
          {section.title}
        </a>
      ))}
    </nav>
  )
}

/** Dos como máximo, las más recientes (`others` ya viene de la más nueva a la más vieja). */
function KeepReading({ others }: { others: BlogArticle[] }) {
  if (others.length === 0) return null
  return (
    <section className={cn(BOX, 'flex flex-col gap-[34px] pb-[90px]')}>
      <Heading size="inner">Sigue leyendo</Heading>
      <GuideGrid articles={others.slice(0, 2)} level={3} />
    </section>
  )
}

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
      <div className={cn(BOX, 'grid grid-cols-1 items-start gap-[30px] py-[52px] tab:grid-cols-[200px_minmax(0,1fr)] tab:gap-10 tab:py-24 web:grid-cols-[270px_minmax(0,1fr)] web:gap-[72px]')}>
        <ArticleIndex article={article} />
        <article className="flex max-w-[700px] min-w-0 flex-col gap-[34px]">
          {article.introHtml && <Html html={article.introHtml} className="gap-3" />}
          {article.sections.map((section) => (
            <section key={section.id} id={section.id} className="flex scroll-mt-4 flex-col gap-3">
              <Heading size="group">{section.title}</Heading>
              <Html html={section.html} className="gap-3" />
            </section>
          ))}
          <div role="note" className="rounded-[28px] bg-hint px-[26px] py-[22px] text-[17px] leading-[1.55] font-semibold text-ink">
            {ARTICLE_NOTICE}
          </div>
        </article>
      </div>
      <KeepReading others={others} />
      {CLOSE}
    </>
  )
}
