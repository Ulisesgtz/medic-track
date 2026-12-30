import { appHost, faqText } from '../../content/faq.ts'
import { INSTALL_PHONES, type InstallPhone } from '../../content/installSteps.ts'
import { useSite } from '../site.ts'
import { Button } from '../ui/Button.tsx'
import { Heading } from '../ui/Heading.tsx'
import { BOX, Columns, PageHead } from '../ui/PageHead.tsx'
import { AFTER_INSTALL_FIGURES, INSTALL_FIGURES } from '../ui/art/Figures.tsx'
import { InstallArt } from '../ui/art/install.tsx'
import { cn } from '../ui/cn.ts'

// Instalar la app (spec 112; referencia/Instalar*): iPhone y Android, cuatro pasos cada uno con su dibujo, y lo que pasa después.

/** El fondo de la sección y el de sus dibujos. */
const TONES: Record<InstallPhone['id'], { section: string; art: string }> = {
  iphone: { section: 'bg-surface', art: 'bg-hint-border' },
  android: { section: 'bg-hint', art: 'bg-confirmed-soft' },
}

function Phone({ phone, address }: { phone: InstallPhone; address: string }) {
  const tone = TONES[phone.id]
  return (
    <section id={phone.id} className={cn('scroll-mt-4 text-ink', tone.section)}>
      <div className={cn(BOX, 'flex flex-col gap-[30px] py-[52px] tab:gap-9 tab:py-24')}>
        <div className="flex flex-col gap-3">
          <Heading size="inner">{phone.title}</Heading>
          <p className="text-[19px] leading-normal text-pretty text-copy">{phone.lead}</p>
        </div>
        {/* role="list": sin viñetas, Safari deja de anunciarla como lista y el número solo se ve. */}
        <ol role="list" className="grid grid-cols-1 gap-8 tab:grid-cols-2 tab:gap-7 web:grid-cols-4">
          {phone.steps.map((step, at) => (
            <li key={step.title} className="flex min-w-0 flex-col gap-3.5 tab:gap-[18px]">
              <InstallArt kind={step.art} address={address} className={tone.art} />
              <div className="flex flex-col gap-2 wrap-anywhere">
                <Heading level={3} size="install" className="flex gap-2.5">
                  <span aria-hidden="true">{at + 1}.</span>
                  {step.title}
                </Heading>
                <p className="text-[17px] leading-normal text-pretty text-copy">{faqText(step.text, address)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function Install() {
  const { settings } = useSite()
  const address = appHost(settings.appOrigin)
  return (
    <>
      <PageHead
        lead="PediTrack se instala como app desde el navegador, sin tiendas de aplicaciones. Elige tu teléfono."
        anchors={INSTALL_PHONES.map((phone) => ({ href: `#${phone.id}`, label: phone.title }))}
        anchorsLabel="Elige tu teléfono"
        figures={INSTALL_FIGURES}
      />
      {INSTALL_PHONES.map((phone) => (
        <Phone key={phone.id} phone={phone} address={address} />
      ))}
      <section className="tone-ink overflow-hidden bg-ink pt-[60px] text-surface">
        <Columns figures={AFTER_INSTALL_FIGURES} className="gap-[18px] pb-7 tab:pb-16">
          <Heading size="inner" className="text-bright">
            Después de instalarla
          </Heading>
          <p className="max-w-[620px] text-xl leading-normal">
            Sin conexión se ve lo último que viste. Los avisos de cada toma llegan al teléfono aunque la app esté cerrada.
          </p>
          <Button href="/preguntas-frecuentes#instalacion-y-uso" variant="link" onInk>
            Ver preguntas sobre la instalación
          </Button>
        </Columns>
      </section>
    </>
  )
}
