import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { PageHeader, type PageHeaderProps } from './PageHeader'
import { pageHeaderButton } from './pageHeaderButton'
import { PAGE_HEADER, loadFailedTitle } from './pageHeaderText'

const back = { label: '← Mateo', to: '/children/k1' }
const show = (props: Partial<PageHeaderProps> & Pick<PageHeaderProps, 'variant'>) =>
  render(
    <MemoryRouter>
      <PageHeader back={back} title="Vitamina D" {...props} />
    </MemoryRouter>,
  )

describe('PageHeader', () => {
  it.each(['phone', 'desktop'] as const)('%s: «← …», one h1, no dark band (H1)', (variant) => {
    const { container } = show({ variant })
    expect(screen.getByRole('link', { name: '← Mateo' })).toHaveAttribute('href', '/children/k1')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(container.querySelector('.bg-band')).toBeNull()
  })

  it('the title is 28 px on the phone and 34 px on the web', () => {
    const { unmount } = show({ variant: 'phone' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-[28px]')
    unmount()
    show({ variant: 'desktop' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-[34px]')
  })

  it('eyebrow, subtitle, a hint or a line chip and «Editar» (H2, H8)', () => {
    const { unmount } = show({
      variant: 'phone',
      eyebrow: 'Suplemento de Mateo',
      subtitle: 'Todos los días · 08:00',
      chip: { label: 'Activo', tone: 'hint' },
      actions: <button className={pageHeaderButton('edit', 'phone')}>Editar</button>,
    })
    expect(screen.getByText('Suplemento de Mateo')).toHaveClass('uppercase')
    expect(screen.getByText('Todos los días · 08:00')).toBeInTheDocument()
    expect(screen.getByText('Activo')).toHaveClass('bg-hint')
    expect(screen.getByRole('button', { name: 'Editar' })).toHaveClass('min-h-11', 'border-action')
    unmount()
    show({ variant: 'desktop', chip: { label: 'Solo registro', tone: 'line' } })
    expect(screen.getByText('Solo registro')).not.toHaveClass('bg-hint')
  })

  it('the buttons have the design’s sizes: solid primary, outlined secondary', () => {
    expect(pageHeaderButton('primary', 'phone')).toContain('min-h-12')
    expect(pageHeaderButton('primary', 'phone', { tall: true })).toContain('min-h-[52px]')
    expect(pageHeaderButton('primary', 'desktop')).toContain('min-h-[52px]')
    expect(pageHeaderButton('primary', 'phone')).toContain('bg-confirmed')
    expect(pageHeaderButton('secondary', 'phone')).toContain('border-action')
  })

  it('«Solo lectura» and the search field (H6, H7)', () => {
    const { container, unmount } = show({ variant: 'phone', readOnly: true, search: <input aria-label="Buscar en el historial" /> })
    expect(screen.getByRole('note')).toHaveTextContent(`${PAGE_HEADER.readOnlyLead} ${PAGE_HEADER.readOnlyRest}`)
    expect(screen.getByRole('textbox', { name: 'Buscar en el historial' }).parentElement).toHaveClass('sticky')
    expect(container.querySelector('header')).not.toContainElement(screen.getByRole('textbox'))
    unmount()
    show({ variant: 'desktop', readOnly: true, search: <input aria-label="Buscar en el historial" /> })
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('textbox'))
  })

  it.each(['phone', 'desktop'] as const)('%s loading: «← …» works and a skeleton says it loads (H9)', (variant) => {
    show({ variant, state: 'loading' })
    expect(screen.getByRole('link', { name: '← Mateo' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: PAGE_HEADER.loading })).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  // specs/110 (FR-005): loading with `avatarSpace`, the title block is built with the loaded one's sizes.
  it.each([
    ['phone', 'h-[52px]', 'text-[28px]'],
    ['desktop', 'h-[60px]', 'text-[34px]'],
  ] as const)('%s loading with `avatarSpace`: the circle and two lines set in the loaded type sizes, without text', (variant, circle, size) => {
    show({ variant, state: 'loading', avatarSpace: true })
    const block = screen.getByRole('status', { name: PAGE_HEADER.loading })
    expect(block.querySelector('.rounded-full')).toHaveClass(circle, 'bg-skel')
    expect(block.querySelector(`.${CSS.escape(size)}`)).toHaveClass('leading-[1.15]')
    expect(block.querySelectorAll('.bg-skel')).toHaveLength(3)
    expect(block.textContent!.trim()).toBe('')
  })

  it('`actionSpace` keeps the place of the button on the web only', () => {
    const bars = (variant: 'phone' | 'desktop', actionSpace: boolean) => {
      const { unmount } = show({ variant, state: 'loading', avatarSpace: true, actionSpace })
      const count = screen.getByRole('status').querySelectorAll('.bg-skel').length
      unmount()
      return count
    }
    expect(bars('desktop', true)).toBe(bars('desktop', false) + 1)
    expect(bars('phone', true)).toBe(bars('phone', false))
  })

  it('`actionSpace` also works with the plain bars', () => {
    show({ variant: 'desktop', state: 'loading', actionSpace: true })
    expect(screen.getByRole('status').querySelectorAll('.bg-skel')).toHaveLength(4)
  })

  it('`announce={false}`: the shapes are drawn without their own announcement', () => {
    const { container } = show({ variant: 'phone', state: 'loading', avatarSpace: true, announce: false })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(container.querySelector('.bg-skel')!.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it.each(['phone', 'desktop'] as const)('%s error: «← …» works, the error is neutral and «Reintentar» asks again (H10)', async (variant) => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    show({ variant, state: 'error', errorWhat: 'la cartilla', onRetry })
    expect(screen.getByRole('link', { name: '← Mateo' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(loadFailedTitle('la cartilla'))
    expect(screen.getByRole('alert')).toHaveTextContent(PAGE_HEADER.errorBody)
    await user.click(screen.getByRole('button', { name: PAGE_HEADER.retry }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('an error without a way to retry only says it', () => {
    show({ variant: 'phone', state: 'error' })
    expect(screen.getByRole('alert')).toHaveTextContent(loadFailedTitle('esta pantalla'))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('the phone side margin is 20 px, or 12 px with the narrow gutter (spec 104); the web has none', () => {
    const margins = (props: Partial<PageHeaderProps>) => {
      const { container, unmount } = show({ variant: 'phone', search: <input aria-label="Buscar" />, state: 'error', ...props })
      const out = [container.querySelector('header'), container.querySelector('.sticky'), screen.getByRole('alert').parentElement].map((e) =>
        e!.className.match(/px-\d/)?.[0],
      )
      unmount()
      return out
    }
    expect(margins({})).toEqual(['px-5', 'px-5', 'px-5'])
    expect(margins({ gutter: 'narrow' })).toEqual(['px-3', 'px-3', 'px-3'])
  })
})

describe('PageHeader, a subtitle with a long word (an email at 200 % text)', () => {
  it.each(['phone', 'desktop'] as const)('breaks it instead of widening the page (%s)', (variant) => {
    render(
      <MemoryRouter>
        <PageHeader variant={variant} back={{ label: '← Inicio', to: '/home' }} title="Mi cuenta" subtitle="una.direccion.muy.larga@example.com" />
      </MemoryRouter>,
    )
    expect(screen.getByText('una.direccion.muy.larga@example.com')).toHaveClass('min-w-0', '[overflow-wrap:anywhere]')
  })
})
