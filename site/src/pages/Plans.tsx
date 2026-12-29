import { FAQ, appHost, faqText } from '../../content/faq.ts'
import { PLAN_CARDS, PLAN_FAQ_IDS, PLAN_TABLE_PRICE, PLAN_TABLE_ROWS } from '../../content/plans.ts'
import { APP_PATHS } from '../layout/nav.ts'
import { appUrl, useSite } from '../site.ts'
import { Button } from '../ui/Button.tsx'
import { Card } from '../ui/Card.tsx'
import { Heading } from '../ui/Heading.tsx'
import { PageShell } from '../ui/Page.tsx'
import { PageHead } from '../ui/PageHead.tsx'
import { Accordion } from '../ui/Accordion.tsx'
import { PlanTable } from '../ui/PlanTable.tsx'

// «Pl» de «Sitio publico - Paginas»: los dos planes, la tabla «Qué incluye cada plan» y tres preguntas del cobro. Sin botón sólido:
// «Empezar gratis» y «Elegir Plan completo» llevan a la app con borde (el sólido es solo «Crear cuenta gratis»).

export function Plans() {
  const { settings } = useSite()
  const host = appHost(settings.appOrigin)
  const questions = PLAN_FAQ_IDS.map((id) => FAQ.find((item) => item.id === id)).filter((item) => item !== undefined)
  return (
    <>
      <PageHead lead="Empieza gratis con 1 hijo. El Plan completo es una sola suscripción para toda la familia. Lo registrado nunca se borra si dejas de pagar." />
      <PageShell>
        <div className="grid grid-cols-1 gap-5 tab:grid-cols-2">
          {PLAN_CARDS.map(({ plan, period, summary }, at) => (
            <Card key={plan.name} as="article" highlighted={at === 1} className="flex flex-col gap-3 p-6">
              <Heading size="card">{plan.name}</Heading>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="min-w-0 font-display text-[68px] leading-none [overflow-wrap:anywhere]">{plan.price}</span>
                <span className="text-base text-copy">{period}</span>
              </div>
              <p className="flex-1 text-base leading-[1.6] text-pretty text-copy">{summary}</p>
              <Button href={at === 0 ? appUrl(settings, APP_PATHS.signup) : appUrl(settings, APP_PATHS.plans)} variant="outline" block>
                {at === 0 ? 'Empezar gratis' : 'Elegir Plan completo'}
              </Button>
            </Card>
          ))}
        </div>
        <section className="flex flex-col gap-6">
          <Heading size="inner">Qué incluye cada plan</Heading>
          <PlanTable rows={PLAN_TABLE_ROWS} price={PLAN_TABLE_PRICE} />
        </section>
        <section className="flex max-w-[860px] flex-col gap-6">
          <Heading size="inner">Preguntas sobre el cobro</Heading>
          <div className="flex flex-col gap-2.5">
            {questions.map((item, at) => (
              <Accordion key={item.id} question={item.question} open={at === 0}>
                {faqText(item.answer, host)}
              </Accordion>
            ))}
          </div>
          <Button href="/preguntas-frecuentes" variant="link" className="self-start">
            Ver todas las preguntas frecuentes →
          </Button>
        </section>
      </PageShell>
    </>
  )
}
