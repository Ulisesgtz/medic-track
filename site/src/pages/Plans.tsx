import { FAQ, appHost, faqText } from '../../content/faq.ts'
import { PLAN_CARDS, PLAN_FAQ_IDS, PLAN_TABLE_PRICE, PLAN_TABLE_ROWS } from '../../content/plans.ts'
import { APP_PATHS } from '../layout/nav.ts'
import { appUrl, useSite } from '../site.ts'
import { Accordion } from '../ui/Accordion.tsx'
import { Button } from '../ui/Button.tsx'
import { Heading } from '../ui/Heading.tsx'
import { BOX, PageHead } from '../ui/PageHead.tsx'
import { PlanTable } from '../ui/PlanTable.tsx'
import { PlanFamily } from '../ui/art/PlanFamily.tsx'
import { cn } from '../ui/cn.ts'

// Planes (mock `Planes` de la spec 112): los dos planes dentro de la franja del encabezado, la tabla «Qué incluye cada plan» y
// tres preguntas del cobro. Precios y límites salen de `content/plans.ts`.

const LOOKS = [
  { card: 'bg-surface text-ink', price: 'text-ink', onInk: false, action: 'Empezar gratis', path: APP_PATHS.signup },
  { card: 'tone-ink bg-ink text-surface', price: 'text-bright', onInk: true, action: 'Elegir Plan completo', path: APP_PATHS.plans },
]

function PlanCards() {
  const { settings } = useSite()
  return (
    <div className={cn(BOX, 'grid grid-cols-1 gap-7 pt-[18px] pb-[76px] tab:grid-cols-2')}>
      {PLAN_CARDS.map(({ plan, period, summary }, at) => {
        const look = LOOKS[at]
        return (
          <div key={plan.name} className="flex min-w-0 flex-col">
            <PlanFamily everyone={at === 1} />
            <article className={cn('relative flex flex-1 flex-col gap-5 rounded-[44px] px-9 py-[38px]', look.card)}>
              <Heading size="card">{plan.name}</Heading>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className={cn('min-w-0 font-display text-[68px] leading-none [overflow-wrap:anywhere]', look.price)}>{plan.price}</span>
                <span className="text-lg font-semibold">{period}</span>
              </p>
              <p className="flex-1 text-[19px] leading-normal">{summary}</p>
              <Button href={appUrl(settings, look.path)} onInk={look.onInk} block>
                {look.action}
              </Button>
            </article>
          </div>
        )
      })}
    </div>
  )
}

function BillingQuestions() {
  const { settings } = useSite()
  const host = appHost(settings.appOrigin)
  const questions = PLAN_FAQ_IDS.map((id) => FAQ.find((item) => item.id === id)).filter((item) => item !== undefined)
  return (
    <section className={cn(BOX, 'grid grid-cols-1 items-start gap-7 pb-[100px] tab:grid-cols-2 tab:gap-10 web:gap-[72px]')}>
      <div className="flex min-w-0 flex-col items-start gap-[18px]">
        <Heading size="inner">Preguntas sobre el cobro</Heading>
        <a href="/preguntas-frecuentes" className="inline-flex min-h-12 items-center text-lg font-extrabold text-action underline underline-offset-[5px]">
          Ver todas las preguntas frecuentes
        </a>
      </div>
      <div className="min-w-0">
        {questions.map((item, at) => (
          <Accordion key={item.id} question={item.question} open={at === 0} compact>
            {faqText(item.answer, host)}
          </Accordion>
        ))}
      </div>
    </section>
  )
}

export function Plans() {
  return (
    <>
      <PageHead
        lead="Empieza gratis con 1 hijo. El Plan completo es una sola suscripción para toda la familia. Lo registrado nunca se borra si dejas de pagar."
        spacing="gap-[18px] pt-[22px]"
      >
        <PlanCards />
      </PageHead>
      <section className={cn(BOX, 'flex flex-col gap-[30px] py-[52px] tab:gap-9 tab:py-24')}>
        <Heading size="inner">Qué incluye cada plan</Heading>
        <PlanTable rows={PLAN_TABLE_ROWS} price={PLAN_TABLE_PRICE} />
      </section>
      <BillingQuestions />
    </>
  )
}
