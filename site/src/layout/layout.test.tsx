import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { SiteContext, loadSettings, type SiteContextValue } from '../site.ts'
import { Breadcrumbs } from './Breadcrumbs.tsx'
import { FOOTER_NOTICE, Footer } from './Footer.tsx'
import { Header } from './Header.tsx'
import { Layout } from './Layout.tsx'
import { MobileMenu } from './MobileMenu.tsx'
import { NAV_ITEMS } from './nav.ts'

function withSite(children: ReactNode, overrides: Partial<SiteContextValue> = {}) {
  const value: SiteContextValue = { settings: loadSettings({}), production: false, hasBlog: false, origin: 'https://pedi-track.com', ...overrides }
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}

const principal = () => screen.getByRole('navigation', { name: 'Principal', hidden: true })
const links = (node: HTMLElement) => within(node).getAllByRole('link', { hidden: true })

describe('Header', () => {
  it('lleva el logo, el menú completo, «Iniciar sesión» hacia la app y «Menú»', () => {
    render(withSite(<Header currentPath="/" />))
    expect(screen.getByRole('link', { name: 'PediTrack' })).toHaveAttribute('href', '/')
    expect(links(principal()).map((link) => link.textContent)).toEqual(NAV_ITEMS.map((item) => item.label))
    const logins = screen.getAllByRole('link', { name: 'Iniciar sesión', hidden: true })
    expect(logins).toHaveLength(2) // el de la barra y el del panel
    for (const login of logins) expect(login).toHaveAttribute('href', 'https://app.pedi-track.com/login')
    expect(logins[0]).toHaveClass('hidden', 'tab:inline-flex')
  })

  it.each([
    ['/', []],
    ['/planes', ['Planes']],
    ['/preguntas-frecuentes', ['Preguntas']],
    ['/instalar', []],
  ])('en %s subraya solo la página actual (nunca «Familia»)', (path, expected) => {
    render(withSite(<Header currentPath={path} />))
    const current = links(principal()).filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent)).toEqual(expected)
    for (const link of current) expect(link).toHaveClass('underline')
  })

  it.each([
    ['/', 'bg-bright', 'fill-brand-tile'],
    ['/funciones', 'bg-bright', 'fill-brand-tile'],
    ['/404', 'bg-bright', 'fill-brand-tile'],
    ['/privacidad', 'bg-ink', 'fill-bright'],
    ['/aviso-de-privacidad', 'bg-hint', 'fill-brand-tile'],
    ['/terminos', 'bg-hint', 'fill-brand-tile'],
  ])('en %s el fondo es %s y el logo va con su versión', (path, background, tile) => {
    render(withSite(<Header currentPath={path} />))
    const banner = screen.getByRole('banner')
    expect(banner).toHaveClass(background)
    expect(banner.classList.contains('tone-ink')).toBe(path === '/privacidad')
    expect(banner.querySelector('rect')).toHaveClass(tile)
  })

  it('«Menú» es un enlace a #menu y el panel va justo después de la barra', () => {
    render(withSite(<Header currentPath="/" />))
    const toggle = screen.getByRole('link', { name: 'Menú', hidden: true })
    expect(toggle).toHaveAttribute('href', '#menu')
    expect(toggle).toHaveAttribute('aria-controls', 'menu')
    expect(toggle.parentElement?.nextElementSibling).toBe(document.getElementById('menu'))
  })

  it('la dirección de la app sale de los ajustes', () => {
    const settings = loadSettings({ SITE_APP_ORIGIN: 'https://dev.pedi-track.com/' })
    render(withSite(<Header currentPath="/" />, { settings }))
    expect(screen.getAllByRole('link', { name: 'Iniciar sesión', hidden: true })[0]).toHaveAttribute('href', 'https://dev.pedi-track.com/login')
  })
})

describe('MobileMenu', () => {
  it('tiene id="menu", los cinco enlaces y el inicio de sesión', () => {
    render(withSite(<MobileMenu currentPath="/privacidad" />))
    const menu = document.getElementById('menu') as HTMLElement
    expect(menu.tagName).toBe('NAV')
    expect(menu).toHaveClass('tone-light')
    expect(links(menu).map((link) => link.textContent)).toEqual([...NAV_ITEMS.map((item) => item.label), 'Iniciar sesión'])
    expect(links(menu).filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Privacidad'])
  })
})

const footerLinks = () => within(screen.getByRole('contentinfo')).getAllByRole('link').map((link) => link.getAttribute('aria-label') ?? link.textContent)

describe('Footer', () => {
  const BASE = ['PediTrack', 'Funciones', 'Planes', 'Instalar la app', 'Preguntas']
  const LEGAL = ['Privacidad y seguridad', 'Aviso de privacidad', 'Términos']

  it('lleva los enlaces en el orden del mock y el aviso fijo', () => {
    render(withSite(<Footer />, { settings: { ...loadSettings({}), contactEmail: '', social: {} } }))
    expect(footerLinks()).toEqual([...BASE, ...LEGAL])
    expect(screen.getByRole('contentinfo')).toHaveClass('tone-ink')
    expect(screen.getByRole('contentinfo')).not.toHaveTextContent('©')
    expect(screen.getByText(FOOTER_NOTICE)).toBeInTheDocument()
    expect(FOOTER_NOTICE).toBe(
      'PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico.',
    )
  })

  it('con correo, redes y artículos listos agrega «Blog» y los contactos al final', () => {
    const settings = { ...loadSettings({}), contactEmail: 'hola@pedi-track.com', social: { facebook: 'https://facebook.com/peditrack', instagram: 'https://instagram.com/peditrack' } }
    render(withSite(<Footer />, { settings, hasBlog: true }))
    expect(footerLinks()).toEqual([...BASE, 'Blog', ...LEGAL, 'Escríbenos', 'Facebook', 'Instagram'])
    expect(screen.getByRole('link', { name: 'Escríbenos' })).toHaveAttribute('href', 'mailto:hola@pedi-track.com')
    expect(screen.getByRole('link', { name: 'Facebook' })).toHaveAttribute('href', 'https://facebook.com/peditrack')
    expect(screen.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/peditrack')
    expect(screen.getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog')
  })

  it('una sola red configurada: solo esa', () => {
    const settings = { ...loadSettings({}), contactEmail: '', social: { instagram: 'https://instagram.com/peditrack' } }
    render(withSite(<Footer />, { settings }))
    expect(footerLinks()).toEqual([...BASE, ...LEGAL, 'Instagram'])
  })
})

describe('Breadcrumbs', () => {
  it('enlaza todas las migas menos la última, que lleva aria-current', () => {
    render(
      <Breadcrumbs
        crumbs={[
          { name: 'Inicio', path: '/' },
          { name: 'Blog y guías', path: '/blog' },
          { name: 'Una guía', path: '/blog/una-guia' },
        ]}
      />,
    )
    const nav = screen.getByRole('navigation', { name: 'Migas de pan' })
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/blog'])
    expect(within(nav).getByText('Una guía')).toHaveAttribute('aria-current', 'page')
  })

  it('sin migas no dibuja nada', () => {
    const { container } = render(<Breadcrumbs crumbs={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('Layout', () => {
  it('pone encabezado, contenido principal con id y pie, y el enlace para saltar al contenido', () => {
    render(withSite(<Layout currentPath="/">contenido</Layout>))
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('id', 'contenido')
    expect(screen.getByRole('main')).toHaveTextContent('contenido')
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveAttribute('href', '#contenido')
  })
})
