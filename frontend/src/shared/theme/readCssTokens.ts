// Test helper (spec 107): reads the --color-* of the @theme block and of the :root[data-theme="dark"] block of
// index.css as token -> hex maps. Not imported by the app.
export type CssTokens = { light: Record<string, string>; dark: Record<string, string> }

const TOKEN = /--color-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g

function blockAfter(css: string, opener: RegExp): string {
  const match = opener.exec(css)
  if (!match) return ''
  let depth = 1
  let i = match.index + match[0].length
  const start = i
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') depth--
    i++
  }
  return css.slice(start, i - 1)
}

function tokensOf(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of block.matchAll(TOKEN)) out[m[1]] = m[2].toLowerCase()
  return out
}

export function readCssTokens(css: string): CssTokens {
  return {
    light: tokensOf(blockAfter(css, /@theme\s*\{/)),
    dark: tokensOf(blockAfter(css, /:root\[data-theme=["']dark["']\]\s*\{/)),
  }
}
