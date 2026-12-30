import type { ReactNode } from 'react'
import { appHost, faqText, homeFaq } from '../../content/faq.ts'
import { PLAN_CARDS } from '../../content/plans.ts'
import { APP_PATHS } from '../layout/nav.ts'
import { appUrl, useSite } from '../site.ts'
import { Accordion } from '../ui/Accordion.tsx'
import { Button } from '../ui/Button.tsx'
import { CheckList } from '../ui/CheckList.tsx'
import { ChildPicker } from '../ui/ChildPicker.tsx'
import { FamilyRow } from '../ui/FamilyRow.tsx'
import { Heading } from '../ui/Heading.tsx'
import { Peg } from '../ui/Peg.tsx'
import { FamilyChat } from '../ui/art/FamilyChat.tsx'
import { PhoneToday } from '../ui/art/PhoneToday.tsx'
import { DoseCapsules, Notice, Recipe } from '../ui/art/Steps.tsx'
import { cn } from '../ui/cn.ts'

// La portada del mock de la spec 112 (referencia/AppWeb.dc.html): los tres diseños salen del mismo HTML, con los cortes
// `tab:` (821 px) y `web:` (1161 px). La caja es de 1280 px de contenido con 40 px de margen (20 en teléfono).

const BOX = 'mx-auto max-w-[1360px] px-5 tab:px-10'
/** El aire de una sección. */
const SECTION = cn(BOX, 'py-[52px] tab:py-[110px]')
/** Dos columnas desde 821 px. La separación en teléfono la pone cada sección: no es la misma en todas. */
const TWO = 'grid grid-cols-1 tab:grid-cols-2 tab:gap-11 web:gap-[72px]'

function Hero() {
  const { settings } = useSite()
  return (
    <section className="overflow-hidden bg-bright">
      <div className={cn(BOX, 'grid grid-cols-1 gap-x-11 pt-2 tab:grid-cols-[minmax(0,1fr)_348px] tab:pt-[30px]')}>
        <div className="flex flex-col items-start gap-4 tab:col-start-1 tab:row-start-1 tab:gap-[22px]">
          <h1 className="font-display text-[48px] leading-[0.98] tracking-[-0.01em] text-balance tab:text-[62px] web:text-[84px]">
            Lo que dijo el pediatra, siempre a la mano
          </h1>
          <p className="max-w-[560px] text-xl leading-normal font-medium">
            La app para registrar los medicamentos y el historial médico de tus hijos: recetas, tomas, vacunas y medidas, con un aviso a la hora de
            cada toma.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button href={appUrl(settings, APP_PATHS.signup)}>Crear cuenta gratis</Button>
            <Button href="#como" variant="link">
              Ver cómo funciona
            </Button>
          </div>
          <p className="text-base font-semibold">Gratis para 1 hijo. Se instala en tu teléfono, sin tiendas.</p>
        </div>
        <div className="mt-[34px] w-full min-w-0 max-w-[348px] justify-self-center tab:col-start-2 tab:row-span-2 tab:row-start-1 tab:mt-0 tab:-mb-[60px] tab:self-end tab:justify-self-end">
          <PhoneToday />
        </div>
        <FamilyRow className="tab:col-start-1 tab:row-start-2" />
      </div>
    </section>
  )
}

// La receta asoma recortada: su recuadro tiene alto fijo. Los otros crecen con la letra grande en vez de cortarla.
const FIXED = 'h-[200px] tab:h-[270px]'
const GROWS = 'min-h-[200px] tab:min-h-[270px]'

const STEPS = [
  { title: 'Foto de la receta', text: 'Se lee en tu teléfono. PediTrack propone los medicamentos y tú los revisas antes de guardar.', color: cn('bg-bright', FIXED), art: <Recipe /> },
  { title: 'Horario de tomas', text: 'Con la frecuencia, la duración y la primera toma, la app arma el horario completo.', color: cn('bg-confirmed-soft', GROWS), art: <DoseCapsules /> },
  { title: 'Aviso a la hora', text: 'Llega al teléfono y a la computadora, aunque la app esté cerrada.', color: cn('bg-hint-border', GROWS), art: <Notice /> },
]

function Steps() {
  return (
    <section id="como" className={cn(SECTION, 'flex flex-col gap-7 tab:gap-11')}>
      <Heading className="max-w-[760px]">De la receta en papel al aviso en tu teléfono</Heading>
      <ol className="grid grid-cols-1 gap-9 tab:grid-cols-3 tab:gap-5 web:gap-8">
        {STEPS.map((step, at) => (
          <li key={step.title} className="flex flex-col gap-3 tab:gap-[18px]">
            <div className={cn('relative flex items-center justify-center overflow-hidden rounded-[36px]', step.color)}>
              {step.art}
            </div>
            <Heading level={3} className="flex items-baseline gap-3">
              <span aria-hidden="true">{at + 1}.</span>
              {step.title}
            </Heading>
            <p className="text-lg leading-normal text-copy">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Children() {
  return (
    <section id="hijos" className="bg-hint">
      <ChildPicker
        className={cn(SECTION, TWO, 'items-center gap-7')}
        intro={
          <>
            <Heading>Cada hijo con su propia ficha</Heading>
            <p className="max-w-[520px] text-[19px] leading-normal text-copy">Toca a uno para ver un ejemplo de lo que se queda guardado.</p>
          </>
        }
      />
    </section>
  )
}

const FAMILY_ITEMS = [
  'Botiquín de la casa, con caducidad y foto de la caja',
  'El teléfono de tu hijo, para que vea y marque sus tomas',
  'Una liga para que el pediatra vea lo que tú elijas, sin crear cuenta',
]

function Family() {
  return (
    <section id="familia" className="bg-confirmed-soft">
      <div className={cn(SECTION, TWO, 'items-center gap-7')}>
        <FamilyChat className="order-2 tab:order-none" />
        <div className="flex flex-col items-start gap-6">
          <Heading>Todos ven quién dio cada toma</Heading>
          <p className="text-xl leading-normal">
            Un expediente médico familiar: comparte a tus hijos con hasta 4 personas en total: papás, abuelos o niñera. Cada quien marca desde su
            teléfono y recibe sus propios avisos.
          </p>
          <CheckList items={FAMILY_ITEMS} className="flex flex-col gap-3 text-lg leading-[1.45]" />
          <p className="text-base font-semibold">Incluido en el Plan completo: una suscripción para toda la familia.</p>
        </div>
      </div>
    </section>
  )
}

const PROMISES = [
  { title: 'Sin anuncios', text: 'No hay publicidad dentro de PediTrack.', line: 'border-bright' },
  { title: 'Sin venta de datos', text: 'Lo que anotas de tu familia no se vende.', line: 'border-surface' },
  { title: 'La receta se lee en tu teléfono', text: 'El texto de la foto se lee ahí mismo.', line: 'border-hint-border' },
  { title: 'Tú decides', text: 'Descarga todos tus datos o elimina tu cuenta cuando quieras.', line: 'border-confirmed-soft' },
]

function Privacy() {
  return (
    <section id="privacidad" className="tone-ink bg-ink text-surface">
      <div className={cn(SECTION, 'flex flex-col gap-7 tab:gap-12')}>
        <div className={cn(TWO, 'items-end gap-[30px]')}>
          <Heading className="text-bright">
            La app anota.
            <br />
            El pediatra decide.
          </Heading>
          <p className="text-xl leading-normal">PediTrack guarda lo que tú escribes, tal cual. No diagnostica, no calcula dosis y no te dice qué hacer.</p>
        </div>
        <div className="grid grid-cols-2 gap-x-[18px] gap-y-[26px] tab:grid-cols-4 tab:gap-7">
          {PROMISES.map((promise) => (
            <div key={promise.title} className={cn('flex flex-col gap-2 border-t-4 pt-[18px]', promise.line)}>
              <h3 className="text-[21px] font-extrabold">{promise.title}</h3>
              <p className="text-[17px] leading-normal text-track">{promise.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function PlanCard({ at, className, children }: { at: 0 | 1; className: string; children: ReactNode }) {
  const { plan, period } = PLAN_CARDS[at]
  return (
    <article className={cn('flex flex-col gap-6 rounded-[36px] px-[26px] py-[30px] tab:rounded-[44px] tab:px-9 tab:py-10', className)}>
      <h3 className="font-display text-[32px] leading-none">{plan.name}</h3>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="min-w-0 font-display text-[64px] leading-none [overflow-wrap:anywhere]">{plan.price}</span>
        <span className="text-lg font-semibold">{period}</span>
      </p>
      <CheckList items={plan.includes} className="flex flex-1 flex-col gap-[11px] text-lg leading-[1.4]" />
      {children}
    </article>
  )
}

function Plans() {
  const { settings } = useSite()
  return (
    <section id="planes" className={cn(SECTION, 'flex flex-col gap-7 tab:gap-11')}>
      <div className="flex flex-col gap-3.5">
        <Heading>Empieza gratis con 1 hijo</Heading>
        <p className="text-xl leading-normal text-copy">Si dejas de pagar, lo que registraste no se borra.</p>
      </div>
      <div className="grid grid-cols-1 gap-7 tab:grid-cols-2">
        <PlanCard at={0} className="bg-hint">
          <Button href={appUrl(settings, APP_PATHS.signup)}>Crear cuenta gratis</Button>
        </PlanCard>
        <PlanCard at={1} className="bg-bright">
          <Button href="/planes" variant="outline">
            Ver el Plan completo
          </Button>
        </PlanCard>
      </div>
    </section>
  )
}

function Questions() {
  const { settings } = useSite()
  const host = appHost(settings.appOrigin)
  return (
    <section id="preguntas" className={cn(BOX, TWO, 'items-start gap-[30px] pb-[60px] tab:pb-[110px]')}>
      <Heading>Antes de crear tu cuenta</Heading>
      <div>
        {homeFaq().map((item, at) => (
          <Accordion key={item.id} question={item.question} open={at === 0}>
            {faqText(item.answer, host)}
          </Accordion>
        ))}
      </div>
    </section>
  )
}

function Closing() {
  const { settings } = useSite()
  return (
    <section className="overflow-hidden bg-bright">
      <div className={cn(BOX, 'flex flex-col items-center gap-[26px] pt-[52px] text-center tab:pt-[88px]')}>
        <Heading className="max-w-[820px]">La próxima receta ya tiene dónde quedarse</Heading>
        <Button href={appUrl(settings, APP_PATHS.signup)}>Crear cuenta gratis</Button>
        <div aria-hidden="true" className="mt-[22px] flex items-end justify-center">
          <Peg who="mama" className="-mb-[60px] w-[124px]" />
          <Peg who="leo" className="-mb-2.5 w-[110px]" />
          <Peg who="sofia" className="-mb-10 w-[108px]" />
        </div>
      </div>
    </section>
  )
}

export function Home() {
  return (
    <>
      <Hero />
      <Steps />
      <Children />
      <Family />
      <Privacy />
      <Plans />
      <Questions />
      <Closing />
    </>
  )
}
