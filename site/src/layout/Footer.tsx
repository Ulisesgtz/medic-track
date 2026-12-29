import { Logo } from '../ui/Logo.tsx'
import { useSite, type SiteSettings } from '../site.ts'

/** El aviso fijo del pie de todas las páginas (decisión 6): la app registra y recuerda, nunca interpreta. */
export const FOOTER_NOTICE = 'PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico.'

interface FooterLink {
  label: string
  href: string
  rel?: string
}

/** El correo y las redes, solo los configurados en `content/site.json`. */
function contactLinks({ contactEmail, social }: SiteSettings): FooterLink[] {
  const email = contactEmail.trim()
  const networks = [
    ['Facebook', social.facebook?.trim()],
    ['Instagram', social.instagram?.trim()],
  ]
  return [
    ...(email ? [{ label: 'Escríbenos', href: `mailto:${email}` }] : []),
    ...networks.flatMap(([label = '', href]) => (href ? [{ label, href, rel: 'noopener' }] : [])),
  ]
}

function footerLinks(settings: SiteSettings, hasBlog: boolean): FooterLink[] {
  return [
    { label: 'Funciones', href: '/funciones' },
    { label: 'Planes', href: '/planes' },
    { label: 'Instalar la app', href: '/instalar' },
    { label: 'Preguntas', href: '/preguntas-frecuentes' },
    ...(hasBlog ? [{ label: 'Blog', href: '/blog' }] : []),
    { label: 'Privacidad y seguridad', href: '/privacidad' },
    { label: 'Aviso de privacidad', href: '/aviso-de-privacidad' },
    { label: 'Términos', href: '/terminos' },
    ...contactLinks(settings),
  ]
}

/** El pie: el logo, una sola fila de enlaces (la del mock más Preguntas y los contactos) y el aviso médico. */
export function Footer() {
  const { settings, hasBlog } = useSite()
  return (
    <footer className="tone-ink bg-ink text-surface">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-8 gap-y-3.5 px-5 py-6 tab:px-10 tab:py-[34px]">
        <Logo href="/" onDark footer />
        <div className="flex flex-wrap gap-x-6 text-base font-semibold">
          {footerLinks(settings, hasBlog).map((link) => (
            <a key={link.label} href={link.href} rel={link.rel} className="inline-flex min-h-11 items-center py-3 text-surface no-underline hover:underline">
              {link.label}
            </a>
          ))}
        </div>
        <p className="w-full text-sm leading-[1.55] text-track">{FOOTER_NOTICE}</p>
      </div>
    </footer>
  )
}
