import { describe, it, expect } from 'vitest'
import { readCssTokens } from './readCssTokens'

const css = `
@import 'tailwindcss';
@theme {
  --font-sans: 'Figtree', sans-serif;
  --color-ink: #04252b; /* texto */
  --color-surface: #FFFFFF;
  --color-med-1: #0e7490;
}
body { color: red; }
@media screen {
  :root[data-theme="dark"] {
    --color-ink: #e6f6f8;
    --color-surface: #0a2f37;
    color-scheme: dark;
  }
}
`

describe('readCssTokens', () => {
  it('reads the --color-* of @theme and of the dark block as two maps', () => {
    const { light, dark } = readCssTokens(css)
    expect(light).toEqual({ ink: '#04252b', surface: '#ffffff', 'med-1': '#0e7490' })
    expect(dark).toEqual({ ink: '#e6f6f8', surface: '#0a2f37' })
  })
  it('returns empty maps when there is no dark block', () => {
    const { light, dark } = readCssTokens('@theme { --color-ink: #04252b; }')
    expect(light).toEqual({ ink: '#04252b' })
    expect(dark).toEqual({})
  })
  it('returns empty maps for text without blocks', () => {
    expect(readCssTokens('body{}')).toEqual({ light: {}, dark: {} })
  })
})
