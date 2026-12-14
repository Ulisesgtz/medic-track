import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_STORAGE_KEY } from '../../shared/theme/themePreference'
import { selectedFill } from '../../shared/ui/selection'
import { AppearanceCard } from './AppearanceCard'

// Spec 107 (US2, contracts/ui-theme.md §5): the card of «Mi cuenta» where the person picks the theme of this device. Phone and web
// are separate designs (useIsDesktop), never one tree with CSS.
const mocks = vi.hoisted(() => ({ desktop: false }))
vi.mock('../../shared/ui/useIsDesktop', () => ({ useIsDesktop: () => mocks.desktop, useIsWide: () => mocks.desktop }))

function show(desktop: boolean) {
  mocks.desktop = desktop
  return render(
    <MemoryRouter initialEntries={['/cuenta']}>
      <AppearanceCard />
    </MemoryRouter>,
  )
}
const group = () => screen.getByRole('radiogroup', { name: 'Tema' })
const radios = () => within(group()).getAllByRole('radio')

beforeEach(() => {
  delete document.documentElement.dataset.theme
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe.each([
  ['teléfono', false, 'Como el teléfono'],
  ['web', true, 'Como el dispositivo'],
] as const)('AppearanceCard, diseño de %s', (_name, desktop, firstLabel) => {
  it('titles the card «Apariencia» and offers three radios in order inside the group «Tema»', () => {
    show(desktop)
    expect(screen.getByRole('heading', { name: 'Apariencia' })).toBeInTheDocument()
    expect(radios().map((r) => r.textContent?.replace('✓', '').trim())).toEqual([firstLabel, 'Claro', 'Oscuro'])
  })

  it('starts on the device option and marks only it as checked', () => {
    show(desktop)
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
  })

  it('reads the saved choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    show(desktop)
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
  })

  it('the chosen one wears selectedFill and a second signal (✓); the others do not', () => {
    show(desktop)
    const [first, light, dark] = radios()
    for (const cls of selectedFill.split(' ')) expect(first).toHaveClass(cls)
    expect(first.textContent).toContain('✓')
    for (const other of [light, dark]) {
      expect(other).not.toHaveClass('bg-action')
      expect(other.textContent).not.toContain('✓')
    }
  })

  it('every option is at least 44 px high (min-h-11 or more) and a real button', () => {
    show(desktop)
    for (const radio of radios()) {
      expect(radio.tagName).toBe('BUTTON')
      expect(radio.className).toMatch(/min-h-(11|12|14)\b/)
      expect(radio.className).toContain('focus-visible:ring-2')
    }
  })

  it('choosing «Oscuro» applies it at once, saves it and does not navigate', async () => {
    show(desktop)
    await userEvent.click(radios()[2])
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    expect(screen.getByRole('heading', { name: 'Apariencia' })).toBeInTheDocument()
  })

  it('choosing the device option removes the saved choice', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    show(desktop)
    await userEvent.click(radios()[0])
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('only the checked radio is in the tab order, and the arrows move the choice inside the group', async () => {
    show(desktop)
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1'])
    radios()[0].focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(radios()[1]).toHaveFocus()
    expect(radios()[1]).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    await userEvent.keyboard('{ArrowDown}')
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true')
    await userEvent.keyboard('{ArrowRight}')
    expect(radios()[0]).toHaveAttribute('aria-checked', 'true')
    await userEvent.keyboard('{ArrowLeft}')
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true')
    await userEvent.keyboard('{ArrowUp}')
    expect(radios()[1]).toHaveAttribute('aria-checked', 'true')
  })

  it('other keys do nothing', () => {
    show(desktop)
    fireEvent.keyDown(radios()[0], { key: 'a' })
    expect(radios()[0]).toHaveAttribute('aria-checked', 'true')
  })

  it('leaves Tab alone (the browser moves the focus) but takes over the arrows', () => {
    show(desktop)
    expect(fireEvent.keyDown(radios()[0], { key: 'Tab' })).toBe(true)
    expect(fireEvent.keyDown(radios()[0], { key: 'ArrowRight' })).toBe(false)
  })

  it('the arrows move from the option that has the focus, not from the chosen one', () => {
    show(desktop)
    // «Como el ...» is chosen; the focus is on «Claro»: ArrowRight goes to «Oscuro».
    radios()[1].focus()
    fireEvent.keyDown(radios()[1], { key: 'ArrowRight' })
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    expect(radios()[2]).toHaveFocus()
  })

  it('lays the options out for its design: a row of three on web, a column on the phone', () => {
    show(desktop)
    expect(group().className).toContain(desktop ? 'grid-cols-3' : 'flex-col')
    expect(group().className).not.toContain(desktop ? 'flex-col' : 'grid-cols-3')
    expect(radios()[0].className).toContain(desktop ? 'min-h-12' : 'min-h-14')
    expect(radios()[0].className).not.toContain(desktop ? 'min-h-14' : 'min-h-12')
  })

  it('takes a choice made in another tab', () => {
    show(desktop)
    act(() => {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }))
    })
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true')
  })
})

describe('AppearanceCard: the two designs are separate', () => {
  it('the phone design says «Como el teléfono» and never «Como el dispositivo»; the web one the opposite', () => {
    const { unmount } = show(false)
    expect(screen.queryByText(/Como el dispositivo/)).toBeNull()
    expect(screen.getByText(/Como el teléfono/)).toBeInTheDocument()
    unmount()
    show(true)
    expect(screen.queryByText(/Como el teléfono/)).toBeNull()
    expect(screen.getByText(/Como el dispositivo/)).toBeInTheDocument()
  })
})
