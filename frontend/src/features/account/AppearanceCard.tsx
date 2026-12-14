import { useRef, type KeyboardEvent } from 'react'
import { useTheme } from '../../shared/theme/useTheme'
import type { ThemePreference } from '../../shared/theme/themePreference'
import { selectedFill } from '../../shared/ui/selection'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { ACCOUNT } from './accountText'
import { cardClass } from './DownloadCard'

// Spec 107 (US2, contracts/ui-theme.md §5): «Apariencia» in «Mi cuenta». No mock: the design system's card, type and the chosen look
// of spec 078 (`selectedFill`) plus a ✓ (the second signal, so it is not only color). Phone and web are separate designs.
const ORDER: ThemePreference[] = ['system', 'light', 'dark']

const optionBase =
  'relative flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 px-4 text-[15px] font-extrabold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface'
const optionIdle = 'border-field-border bg-surface text-ink hover:border-action hover:bg-hint'

/** Arrow keys move the choice (and the focus) inside the group, wrapping at the ends. */
function nextOf(current: ThemePreference, key: string): ThemePreference | null {
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0
  if (step === 0) return null
  return ORDER[(ORDER.indexOf(current) + step + ORDER.length) % ORDER.length]
}

export function AppearanceCard() {
  const desktop = useIsDesktop()
  const { preference, setPreference } = useTheme()
  const refs = useRef<Partial<Record<ThemePreference, HTMLButtonElement | null>>>({})
  const labels: Record<ThemePreference, string> = {
    system: desktop ? ACCOUNT.themeSystemWeb : ACCOUNT.themeSystemPhone,
    light: ACCOUNT.themeLight,
    dark: ACCOUNT.themeDark,
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, from: ThemePreference) {
    // From the option that has the focus (it can differ from the chosen one, e.g. after a click elsewhere), not from the chosen one.
    const next = nextOf(from, event.key)
    if (!next) return
    event.preventDefault()
    setPreference(next)
    refs.current[next]?.focus()
  }

  return (
    <section className={cardClass} aria-labelledby="appearance-title">
      <h2 id="appearance-title" className="text-[17px] font-black text-ink">
        {ACCOUNT.appearanceTitle}
      </h2>
      <p className="text-[15px] leading-relaxed text-body">{ACCOUNT.appearanceBody}</p>
      <div
        role="radiogroup"
        aria-label={ACCOUNT.themeGroup}
        className={desktop ? 'grid grid-cols-3 gap-3' : 'flex flex-col gap-2'}
      >
        {ORDER.map((option) => {
          const chosen = preference === option
          return (
            <button
              key={option}
              ref={(el) => {
                refs.current[option] = el
              }}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={chosen ? 0 : -1}
              onClick={() => setPreference(option)}
              onKeyDown={(event) => onKeyDown(event, option)}
              className={`${optionBase} ${desktop ? 'min-h-12' : 'min-h-14 justify-start'} ${chosen ? selectedFill : optionIdle}`}
            >
              {chosen && <span aria-hidden="true">✓</span>}
              {labels[option]}
            </button>
          )
        })}
      </div>
    </section>
  )
}
