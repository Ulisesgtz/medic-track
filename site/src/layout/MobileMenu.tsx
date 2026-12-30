import { appUrl, useSite } from '../site.ts'
import { cn } from '../ui/cn.ts'
import { APP_PATHS, NAV_ITEMS } from './nav.ts'

const LINK = 'py-[13px] text-[21px] font-extrabold decoration-[3px] underline-offset-[7px]'

/**
 * El panel del menú (teléfono e intermedio), que se despliega en su lugar. Está siempre en el HTML con `id="menu"`: sin
 * JavaScript lo muestra `:target` y con `menu.ts`, `data-open`. En la web no existe: ahí el menú completo va en la barra.
 */
export function MobileMenu({ currentPath }: { currentPath: string }) {
  const { settings } = useSite()
  return (
    <nav id="menu" aria-label="Menú principal" className="site-menu tone-light mt-3.5 flex-col rounded-[28px] bg-surface px-6 pt-3.5 pb-5">
      {NAV_ITEMS.map((item) => (
        <a
          key={item.label}
          href={item.href}
          aria-current={item.path === currentPath ? 'page' : undefined}
          className={cn(LINK, 'text-ink', item.path === currentPath ? 'underline' : 'no-underline')}
        >
          {item.label}
        </a>
      ))}
      <a href={appUrl(settings, APP_PATHS.login)} className={cn(LINK, 'text-action no-underline')}>
        Iniciar sesión
      </a>
    </nav>
  )
}
