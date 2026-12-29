import { datedStatus, readLegalDoc, readLegalStatus, updatedLine, type LegalDoc } from '../content/legal.ts'
import { useSite } from '../site.ts'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageHead } from '../ui/PageHead.tsx'
import { PRIVACY_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'

// La plantilla «Lg» de «Sitio publico - Legal» (Privacidad y seguridad, Aviso de privacidad y Términos): el encabezado con el H1 y la fecha de la
// última actualización, y las secciones. En la web, el índice «Contenido» a la izquierda con un enlace a cada sección. El texto sale de
// legal/*.md (src/content/legal.ts); la nota de borrador solo se muestra fuera de producción.

/** El texto de un documento ya convertido a HTML por `marked` a partir de un archivo del repositorio (no de un visitante). */
function Html({ html, className }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

const BODY = 'flex flex-col gap-2.5'

export function Legal({ doc }: { doc: LegalDoc }) {
  const { production } = useSite()
  const content = readLegalDoc(doc)
  const updated = updatedLine(datedStatus(doc, readLegalStatus()))
  // «Privacidad y seguridad» es una página de marca (tinta, con su entrada arriba); los otros dos, documentos.
  const branded = doc === 'privacidad-y-seguridad'
  return (
    <>
      {branded ? (
        <PageHead tone="ink" leadHtml={content.introHtml} note={updated} figures={PRIVACY_FIGURES} />
      ) : (
        <PageHead tone="light" note={updated} />
      )}
      <div className="bg-canvas pt-7 pb-14 web:pt-14 web:pb-24">
        <div className={cn(BOX, 'grid grid-cols-1 items-start web:grid-cols-[300px_1fr] web:gap-14')}>
          <nav
            aria-label="Contenido"
            className="hidden self-start web:sticky web:top-4 web:flex web:flex-col web:gap-0.5 web:rounded-[20px] web:border web:border-line web:bg-surface web:p-4"
          >
            <span className="pb-2 text-[19px] font-extrabold text-ink">Contenido</span>
            {content.sections.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="flex min-h-11 items-center text-[15px] font-bold text-action no-underline">
                {section.title}
              </a>
            ))}
          </nav>
          <article className="flex max-w-[660px] flex-col gap-9">
            {!production && (
              <div role="note" className="rounded-[14px] border border-hint-border bg-hint px-4 py-3.5 text-[15px] leading-[1.5] font-semibold text-ink">
                Borrador para revisión legal: un abogado debe revisarlo antes de publicarse. Lo que va entre corchetes lo completa PediTrack.
              </div>
            )}
            {!branded && content.introHtml && <Html html={content.introHtml} className={BODY} />}
            {content.sections.map((section) => (
              <section key={section.id} id={section.id} className={cn('flex scroll-mt-4 flex-col', branded ? 'gap-5' : 'gap-3')}>
                <Heading size={branded ? 'inner' : 'legal'}>{section.title}</Heading>
                <Html html={section.html} className={BODY} />
              </section>
            ))}
          </article>
        </div>
      </div>
    </>
  )
}

export const PrivacyAndSecurity = () => <Legal doc="privacidad-y-seguridad" />
export const PrivacyNotice = () => <Legal doc="aviso-de-privacidad" />
export const Terms = () => <Legal doc="terminos-y-condiciones" />
