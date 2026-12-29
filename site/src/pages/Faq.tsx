import { appHost, faqByTopic, faqText, topicId } from '../../content/faq.ts'
import { useSite } from '../site.ts'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageClose, PageHead } from '../ui/PageHead.tsx'
import { Accordion } from '../ui/Accordion.tsx'
import { CLOSE_FIGURES, FAQ_FIGURES } from '../ui/art/Figures.tsx'
import { cn } from '../ui/cn.ts'

// Preguntas (mock `Preguntas` de la spec 112): 15 preguntas en 5 temas, con sus anclas en el encabezado y, desde `tab:`, el nombre
// del tema a la izquierda. Es la única página con el JSON-LD FAQPage (seo.tsx).

export function Faq() {
  const { settings } = useSite()
  const host = appHost(settings.appOrigin)
  const groups = faqByTopic()
  return (
    <>
      <PageHead
        lead="Respuestas cortas sobre qué es, cuánto cuesta, cómo se instala y cómo se cuidan tus datos."
        anchors={groups.map((group) => ({ href: `#${topicId(group.topic)}`, label: group.topic }))}
        anchorsLabel="Temas"
        figures={FAQ_FIGURES}
      />
      <div className={cn(BOX, 'flex flex-col gap-[30px] py-[52px] tab:gap-16 tab:py-24')}>
        {groups.map((group, groupAt) => (
          <section
            key={group.topic}
            id={topicId(group.topic)}
            aria-labelledby={`${topicId(group.topic)}-titulo`}
            className="grid grid-cols-1 gap-2 tab:grid-cols-[220px_minmax(0,1fr)] tab:gap-x-10 web:grid-cols-[320px_minmax(0,1fr)] web:gap-x-16 tab:gap-y-5"
          >
            <Heading size="group" id={`${topicId(group.topic)}-titulo`}>
              {group.topic}
            </Heading>
            <div>
              {group.items.map((item, at) => (
                <Accordion key={item.id} id={item.id} question={item.question} open={groupAt === 0 && at === 0} compact>
                  {faqText(item.answer, host)}
                </Accordion>
              ))}
            </div>
          </section>
        ))}
      </div>
      <PageClose title="Empieza gratis con 1 hijo" figures={CLOSE_FIGURES} />
    </>
  )
}
