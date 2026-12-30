import { datedStatus, readLegalDoc, readLegalStatus, updatedLine, type LegalDoc } from '../content/legal.ts'
import { useSite } from '../site.ts'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageHead } from '../ui/PageHead.tsx'
import { cn } from '../ui/cn.ts'

// La plantilla de los documentos (spec 112; referencia/Legal*): Aviso de privacidad y Términos. El encabezado con el H1 y la fecha, el
// índice «Contenido» y cada sección plegable. Todas salen abiertas en el HTML (se lee e imprime entero sin JavaScript); src/legal.ts las
// cierra en pantallas angostas. El texto sale de legal/*.md (src/content/legal.ts); la nota de borrador solo se muestra fuera de producción.

/** El texto de un documento ya convertido a HTML por `marked` a partir de un archivo del repositorio (no de un visitante). */
function Html({ html, className }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: linkEmails(html) }} />
}

/** El cuerpo como lo pide el mock: los enlaces en tinta, las negritas del color del texto y las listas numeradas más adentro. */
const BODY =
  'flex flex-col gap-3 wrap-anywhere [&_a]:font-[inherit] [&_a]:text-ink [&_h3]:text-[19px] [&_h3]:font-bold [&_ol]:pl-10 [&_strong]:text-copy'

/** En el mock, el correo en negritas es un enlace para escribir; el documento solo lo trae en negritas. */
const linkEmails = (html: string) => html.replace(/(<strong[^>]*>)([^<\s]+@[^<\s]+)(<\/strong>)/g, '$1<a href="mailto:$2" class="underline">$2</a>$3')

export function Legal({ doc }: { doc: Exclude<LegalDoc, 'privacidad-y-seguridad'> }) {
  const { production } = useSite()
  const content = readLegalDoc(doc)
  return (
    <>
      <PageHead tone="light" note={updatedLine(datedStatus(doc, readLegalStatus()))} />
      <div className="bg-surface pt-14 pb-[52px] tab:pb-24">
        <div
          data-legal
          className={cn(
            BOX,
            'grid grid-cols-1 items-start gap-[30px] tab:grid-cols-[200px_minmax(0,1fr)] tab:gap-10 web:grid-cols-[270px_minmax(0,1fr)] web:gap-[72px]',
          )}
        >
          <nav aria-label="Contenido" className="flex min-w-0 flex-col items-start wrap-anywhere">
            <span className="mb-2 text-[19px] font-extrabold text-ink">Contenido</span>
            {content.sections.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="flex min-h-11 items-center py-2 text-base leading-[1.35] font-semibold text-action underline underline-offset-4">
                {section.title}
              </a>
            ))}
            {/* Sin JavaScript todo está abierto y el botón no haría nada: lo muestra src/legal.ts donde cierra secciones. */}
            <button type="button" data-open-all hidden className="mt-3 min-h-11 rounded-[22px] border-2 border-ink px-5 text-base font-bold text-ink">
              Abrir todas
            </button>
          </nav>
          <article className="max-w-[760px] min-w-0">
            {!production && (
              <div role="note" className="mb-3.5 rounded-[28px] bg-pending-soft px-[26px] py-5 text-[17px] leading-normal font-semibold text-ink">
                Borrador para revisión legal: un abogado debe revisarlo antes de publicarse. Lo que va entre corchetes lo completa PediTrack.
              </div>
            )}
            {content.introHtml && <Html html={content.introHtml} className={cn(BODY, 'pt-3')} />}
            {content.sections.map((section) => (
              <details key={section.id} id={section.id} open className="scroll-mt-4 border-b-2 border-hint-border">
                {/* La letra también aquí: de ella sale el tamaño del triángulo, como en el mock. */}
                <summary className="cursor-pointer py-5 font-display text-[22px] leading-[1.15] text-ink tab:text-[26px]">
                  <Heading size="legal" className="inline">
                    {section.title}
                  </Heading>
                </summary>
                <Html html={section.html} className={cn(BODY, 'pb-4')} />
              </details>
            ))}
          </article>
        </div>
      </div>
    </>
  )
}

export const PrivacyNotice = () => <Legal doc="aviso-de-privacidad" />
export const Terms = () => <Legal doc="terminos-y-condiciones" />
