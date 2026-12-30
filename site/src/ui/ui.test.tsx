import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Accordion } from './Accordion.tsx'
import { Button } from './Button.tsx'
import { Heading } from './Heading.tsx'
import { Tag as PlanTag } from './Tag.tsx'
import { LOGO, WORDMARK } from './logoShape.ts'
import { Logo, LogoMark } from './Logo.tsx'
import { PlanTable } from './PlanTable.tsx'
import { cn } from './cn.ts'

describe('cn', () => {
  it('une solo lo que es texto', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b')
  })
})

describe('Logo', () => {
  it('el enlace se anuncia «PediTrack» una sola vez y lleva a su página', () => {
    render(<Logo href="/" />)
    const link = screen.getByRole('link', { name: 'PediTrack' })
    expect(link).toHaveAttribute('href', '/')
    expect(link).toHaveTextContent(/^$/)
    for (const svg of link.querySelectorAll('svg')) expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('la cápsula con cara es decorativa, sin clipPath ni ids que se repitan', () => {
    const { container } = render(
      <>
        <LogoMark />
        <LogoMark onDark size={38} />
      </>,
    )
    const svgs = container.querySelectorAll('svg')
    expect(svgs).toHaveLength(2)
    for (const svg of svgs) {
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(svg.querySelectorAll('circle')).toHaveLength(2)
      expect(svg.querySelector(`path[d="${LOGO.smile.d}"]`)).not.toBeNull()
    }
    expect(container.querySelector('[id]')).toBeNull()
    expect(container.querySelector('clipPath')).toBeNull()
    expect(svgs[1]).toHaveAttribute('width', '38')
  })

  it.each([
    ['fondo claro', false, 'fill-brand-tile', 'fill-brand-half', 'fill-current', 'text-ink'],
    ['fondo oscuro', true, 'fill-bright', 'fill-confirmed', 'fill-current', 'text-surface'],
  ])('en %s usa sus colores y el nombre va como trazo del color del texto', (_, onDark, tile, half, name, text) => {
    render(<Logo href="/" onDark={onDark} />)
    const [mark, wordmark] = screen.getByRole('link').querySelectorAll('svg')
    expect(mark.querySelector('rect')).toHaveClass(tile)
    expect(mark.querySelector(`path[d="${LOGO.bottom}"]`)).toHaveClass(half)
    expect(mark.querySelector('circle')).toHaveClass('fill-on-bright')
    expect(wordmark).toHaveClass(name)
    expect(wordmark.querySelector('path')).toHaveAttribute('d', WORDMARK.d)
    expect(screen.getByRole('link')).toHaveClass(text)
  })

  it('en el encabezado mide 44 px y en el pie 40, con el nombre de 26 y 24 px de letra', () => {
    const sizes = (footer: boolean) => {
      const { container, unmount } = render(<Logo href="/" footer={footer} />)
      const [mark, wordmark] = container.querySelectorAll('svg')
      const found = [mark.getAttribute('width'), wordmark.getAttribute('height')]
      unmount()
      return found
    }
    expect(sizes(false)).toEqual(['44', '22.83'])
    expect(sizes(true)).toEqual(['40', '21.07'])
  })
})

describe('Button', () => {
  it('es siempre un enlace real, de 44 px o más de alto', () => {
    render(
      <>
        <Button href="/a">Sólido</Button>
        <Button href="/b" variant="outline" block>
          Borde
        </Button>
        <Button href="/c" variant="link">
          Enlace
        </Button>
      </>,
    )
    expect(screen.getByRole('link', { name: 'Sólido' })).toHaveClass('min-h-14', 'bg-ink', 'text-surface')
    expect(screen.getByRole('link', { name: 'Borde' })).toHaveClass('min-h-14', 'border-2', 'border-ink', 'text-ink')
    expect(screen.getByRole('link', { name: 'Borde' }).className).toContain('w-full')
    expect(screen.getByRole('link', { name: 'Enlace' })).toHaveClass('min-h-12')
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Estados de los botones', () => {
  it.each([
    ['solid', 'hover:bg-ink-soft', 'active:bg-ink-soft'],
    ['outline', 'hover:bg-hint', 'active:bg-hint-edge'],
    ['link', 'hover:underline', 'active:text-ink-soft'],
  ] as const)('%s responde al pasar el cursor y al presionar', (variant, hover, active) => {
    render(
      <Button href="/a" variant={variant}>
        Botón
      </Button>,
    )
    expect(screen.getByRole('link', { name: 'Botón' })).toHaveClass(hover, active)
  })
})

describe('Button sobre tinta', () => {
  it('el relleno va en cian con texto tinta y el de borde en blanco', () => {
    render(
      <>
        <Button href="/a" onInk>
          Relleno
        </Button>
        <Button href="/b" variant="outline" onInk>
          Borde
        </Button>
      </>,
    )
    expect(screen.getByRole('link', { name: 'Relleno' })).toHaveClass('bg-bright', 'text-ink', 'hover:bg-bright-soft')
    expect(screen.getByRole('link', { name: 'Borde' })).toHaveClass('border-surface', 'text-surface', 'hover:bg-ink-soft')
  })
})

describe('Accordion', () => {
  it('es un <details> con su id, cerrado salvo que se pida abierto', () => {
    const { container } = render(
      <>
        <Accordion question="¿Uno?" id="uno" open>
          Sí.
        </Accordion>
        <Accordion question="¿Dos?">No.</Accordion>
      </>,
    )
    const [one, two] = container.querySelectorAll('details')
    expect(one).toHaveAttribute('id', 'uno')
    expect(one.open).toBe(true)
    expect(two.open).toBe(false)
    expect(one.querySelector('summary')).toHaveTextContent('¿Uno?')
    expect(one).toHaveTextContent('Sí.')
  })
})

describe('Heading', () => {
  it('H2 con la letra de títulos en la medida de la portada o de las interiores, y H3', () => {
    render(
      <>
        <Heading>Portada</Heading>
        <Heading size="inner" id="x">
          Interior
        </Heading>
        <Heading level={3}>Tercero</Heading>
      </>,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Portada' })).toHaveClass('font-display', 'text-[38px]', 'tab:text-[46px]', 'web:text-[58px]')
    expect(screen.getByRole('heading', { level: 2, name: 'Interior' })).toHaveClass('text-[36px]', 'tab:text-[42px]', 'web:text-[52px]')
    expect(screen.getByRole('heading', { level: 2, name: 'Interior' })).toHaveAttribute('id', 'x')
    expect(screen.getByRole('heading', { level: 3, name: 'Tercero' })).toHaveClass('font-display', 'text-[28px]')
  })
})

describe('Tag', () => {
  it('«Plan gratis» va con borde y «Plan completo» (o lo que lo pide) relleno', () => {
    render(
      <>
        <PlanTag>Plan gratis</PlanTag>
        <PlanTag filled>Plan completo</PlanTag>
      </>,
    )
    expect(screen.getByText('Plan gratis')).toHaveClass('border-2', 'border-ink', 'bg-transparent')
    expect(screen.getByText('Plan completo')).toHaveClass('bg-ink', 'text-surface')
  })
})

describe('PlanTable', () => {
  const rows = [
    { feature: 'Hijos registrados', free: '1', full: 'Hasta 10' },
    { feature: 'Consultas con receta', free: 'included' as const, full: 'included' as const },
    { feature: 'Gráfica de crecimiento', free: 'excluded' as const, full: 'included' as const },
  ]

  it('es una tabla real con encabezados de columna y de fila', () => {
    render(<PlanTable rows={rows} />)
    const table = screen.getByRole('table', { name: 'Comparación de planes' })
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Función', 'Gratis', 'Plan completo'])
    expect(within(table).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(rows.map((row) => row.feature))
    expect(within(table).getAllByRole('row')).toHaveLength(4)
  })

  it('«Incluido» y «No incluido» llevan icono y texto, y la etiqueta accesible', () => {
    render(<PlanTable rows={rows} label="Otra tabla" />)
    const table = screen.getByRole('table', { name: 'Otra tabla' })
    const included = within(table).getAllByRole('cell', { name: 'Incluido' })
    const excluded = within(table).getAllByRole('cell', { name: 'No incluido' })
    expect(included).toHaveLength(3)
    expect(excluded).toHaveLength(1)
    expect(excluded[0].querySelector('svg')).not.toBeNull()
    expect(excluded[0]).toHaveTextContent('No incluido')
    expect(within(table).getByRole('cell', { name: '1' })).toBeInTheDocument()
    expect(within(table).getByRole('cell', { name: 'Hasta 10' })).toBeInTheDocument()
  })
})
