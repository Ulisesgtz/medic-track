import { Logo } from '../ui/Logo.tsx'
import { cn } from '../ui/cn.ts'
import { INK_OUTLINE_STATES, OUTLINE_STATES } from '../ui/states.ts'
import { appUrl, useSite } from '../site.ts'
import { MobileMenu } from './MobileMenu.tsx'
import { APP_PATHS, NAV_ITEMS, headerTone, type HeaderTone } from './nav.ts'

const TONES: Record<HeaderTone, { header: string; text: string; button: string }> = {
  cyan: { header: 'bg-bright', text: 'text-ink', button: cn('border-ink text-ink', OUTLINE_STATES) },
  ink: { header: 'tone-ink bg-ink', text: 'text-surface', button: cn('border-surface text-surface', INK_OUTLINE_STATES) },
  light: { header: 'bg-hint', text: 'text-ink', button: cn('border-ink text-ink', OUTLINE_STATES) },
}

/** «Iniciar sesión» y «Menú»: píldoras de 48 px con borde. */
const PILL = 'min-h-12 cursor-pointer items-center rounded-3xl border-2 bg-transparent px-5 text-base font-extrabold whitespace-nowrap no-underline'

/**
 * El encabezado. Tres diseños con el mismo HTML (spec 112, R8): hasta 820 px solo «Menú»; de 821 a 1160, «Iniciar sesión» y
 * «Menú»; desde 1161, el menú completo con la página actual subrayada. Sin JavaScript «Menú» es un enlace a `#menu` y el panel,
 * que va justo después de la barra, se muestra con `:target`.
 */
export function Header({ currentPath }: { currentPath: string }) {
  const { settings } = useSite()
  const tone = headerTone(currentPath)
  const { header, text, button } = TONES[tone]
  return (
    <header className={header}>
      <div className="mx-auto max-w-[1360px] px-5 pt-[22px] tab:px-10">
        <div className="flex items-center gap-8">
          <Logo href="/" onDark={tone === 'ink'} />
          <nav aria-label="Principal" className="hidden gap-7 text-[17px] font-bold web:flex">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                aria-current={item.path === currentPath ? 'page' : undefined}
                className={cn(
                  'py-3 decoration-[3px] underline-offset-[7px]',
                  text,
                  item.path === currentPath ? 'underline' : 'no-underline',
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <a href={appUrl(settings, APP_PATHS.login)} className={cn(PILL, button, 'ml-auto hidden tab:inline-flex')}>
            Iniciar sesión
          </a>
          <a id="menu-toggle" href="#menu" aria-controls="menu" className={cn(PILL, button, 'ml-auto inline-flex tab:ml-0 web:hidden')}>
            Menú
          </a>
        </div>
        <MobileMenu currentPath={currentPath} />
      </div>
    </header>
  )
}
