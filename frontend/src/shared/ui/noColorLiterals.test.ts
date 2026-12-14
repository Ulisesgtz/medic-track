import { describe, it, expect } from 'vitest'

// BACKLOG, "Subir literales a @theme" (feature 028): colors are tokens of `index.css` (`bg-bright-soft`, `text-body`…),
// never a literal in a class (`text-[#67e8f9]`), so a new screen reuses the system instead of inventing another tone.
// An SVG's own `fill="#…"` (the Google logo) is a brand mark, not a class, and is not covered.
const files = import.meta.glob('../../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const LITERAL_COLOR_CLASS = /[a-z0-9:-]+-\[#[0-9a-fA-F]{3,8}\]/g

// Spec 107 (modo oscuro): a color that is not a token of @theme does not change with the theme, so the classes of
// Tailwind's own palette (`text-slate-600`, `bg-emerald-800`, `border-red-700`) and the fixed `bg-white`, `bg-black`,
// `text-black` and `border-white` are rejected too, with any variant prefix (`hover:`, `focus:`, `disabled:`…).
//
// Allowed on purpose, and so not matched by the pattern:
//  - `text-white`, `stroke-white`, `ring-white` and `outline-white`: they sit on `band`, `confirmed` or `ink-soft`,
//    which are dark in both themes (the text over `bg-action` and `bg-med-*` is `text-on-action` / `text-on-med`).
//  - Every class with the `print:` variant: it only applies on paper, where the theme never reaches (FR-009).
//  - `features/account-signup/GoogleSignupButton.tsx`: Google's brand colors.
const PALETTE_FAMILIES =
  'slate|gray|zinc|neutral|stone|red|rose|emerald|green|cyan|sky|teal|amber|yellow|orange|blue|indigo|violet|purple|pink'
const PALETTE_CLASS = new RegExp(
  `(?<![\\w-])(?:[a-z-]+:)*(?:(?:[a-z]+-)+(?:${PALETTE_FAMILIES})-\\d{2,3}|bg-white|bg-black|text-black|border-white)(?![\\w-])`,
  'g',
)
// `bg-action` and `text-white` in the same quoted string (a ternary keeps each color with its own fill).
const WHITE_ON_ACTION = /\bbg-action\b[^'"`]*\btext-white\b|\btext-white\b[^'"`]*\bbg-action\b/g
const WHITE_ON_ERROR = /\bbg-error\b(?!-)[^'"`]*\btext-white\b|\btext-white\b[^'"`]*\bbg-error\b(?!-)/g
const PALETTE_EXEMPT_FILES = /GoogleSignupButton\.tsx$/

function paletteClasses(source: string): string[] {
  return (source.match(PALETTE_CLASS) ?? []).filter((cls) => !cls.startsWith('print:'))
}

describe('color tokens', () => {
  it('no class in the app writes a literal color: it is a token of @theme', () => {
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) => (source.match(LITERAL_COLOR_CLASS) ?? []).map((literal) => `${path}: ${literal}`))

    expect(Object.keys(files).length).toBeGreaterThan(50)
    expect(offenders).toEqual([])
  })

  it('no class in the app uses a color of Tailwind\'s palette: it is a token of @theme', () => {
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path) && !PALETTE_EXEMPT_FILES.test(path))
      .flatMap(([path, source]) => paletteClasses(source).map((cls) => `${path}: ${cls}`))

    expect(offenders).toEqual([])
  })

  it('the text over `bg-action` is `text-on-action`, never `text-white` (the fill turns light in the dark theme)', () => {
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) => (source.match(WHITE_ON_ACTION) ?? []).map((found) => `${path}: ${found}`))

    expect(offenders).toEqual([])
  })

  it('the text over `bg-error` is `text-on-error`, never `text-white` (the fill turns light pink in the dark theme)', () => {
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) => (source.match(WHITE_ON_ERROR) ?? []).map((found) => `${path}: ${found}`))

    expect(offenders).toEqual([])
  })

  it('the error guard sees white text on the error fill', () => {
    expect('className="rounded-full bg-error text-[12px] text-white"'.match(WHITE_ON_ERROR)).not.toBeNull()
    expect('className="rounded-full bg-error text-on-error"'.match(WHITE_ON_ERROR)).toBeNull()
  })

  it('a token that is a fill or a border is never the other thing: its dark value would not read', () => {
    // `ink-soft` is a fill (white text on it): text uses `label`. `hint-border` is a border: light text on the band uses `on-band`.
    // `hint-edge` is a border and a progress track (light cyan in light, dark in dark): light text on the band is `on-band-soft`.
    // `confirmed-strong` is text on `confirmed-soft` (light mint in dark): the solid hover uses `confirmed-hover`.
    const WRONG_ROLE = /(?<![\w-])(?:[a-z-]+:)*(?:text-ink-soft|text-hint-border|text-hint-edge|bg-confirmed-strong)(?![\w-])/g
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) => (source.match(WRONG_ROLE) ?? []).map((found) => `${path}: ${found}`))

    expect(offenders).toEqual([])
  })

  it('the text over a fill that is the same in both themes (bright, mint) is `text-on-bright`, never `text-ink` (ink turns light in dark)', () => {
    const FIXED_FILL = /\bbg-(?:bright|mint)\b(?!-)[^'"`]*\btext-ink\b|\btext-ink\b[^'"`]*\bbg-(?:bright|mint)\b(?!-)/g
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) => (source.match(FIXED_FILL) ?? []).map((found) => `${path}: ${found}`))

    expect(offenders).toEqual([])
  })

  it('the text over a medication color is `text-on-med`, never `text-white`', () => {
    const offenders = Object.entries(files)
      .filter(([path]) => !/\.test\.|test-utils/.test(path))
      .flatMap(([path, source]) =>
        source
          .split('\n')
          .filter((line) => /medBg\(|bg-med-\d|labelBackground/.test(line) && /\btext-white\b/.test(line))
          .map((line) => `${path}: ${line.trim()}`),
      )

    expect(offenders).toEqual([])
  })

  it('the action guard sees white text on the action fill and lets a ternary keep each color with its fill', () => {
    expect('className="rounded-full bg-action px-3 text-white"'.match(WHITE_ON_ACTION)).not.toBeNull()
    expect("on ? 'bg-confirmed text-white' : 'bg-action text-on-action'".match(WHITE_ON_ACTION)).toBeNull()
  })

  it('the palette guard sees a palette color with or without a variant prefix', () => {
    const source = 'className="text-slate-600 hover:bg-emerald-800 placeholder:text-slate-500 bg-white disabled:bg-black/40 border-red-700"'
    expect(paletteClasses(source)).toEqual([
      'text-slate-600',
      'hover:bg-emerald-800',
      'placeholder:text-slate-500',
      'bg-white',
      'disabled:bg-black',
      'border-red-700',
    ])
  })

  it('the palette guard lets tokens, white text, print: classes and unrelated words through', () => {
    const source =
      'className="text-muted bg-surface text-white stroke-white ring-white outline-white print:text-black print:border-slate-300 font-black bg-band text-on-action"'
    expect(paletteClasses(source)).toEqual([])
  })

  it('the guard sees a literal color when there is one', () => {
    expect('className="text-[#67e8f9] border-[#fff]"'.match(LITERAL_COLOR_CLASS)).toEqual(['text-[#67e8f9]', 'border-[#fff]'])
    expect('className="text-bright-soft rounded-[14px]"'.match(LITERAL_COLOR_CLASS)).toBeNull()
  })
})
