import { LOGO } from '../../../shared/ui/logoShape'
import { DL } from '../doctorLinkText'

const T = DL.viewer

/**
 * The light values of `brand-tile`, `brand-half`, `surface` and `on-bright` (index.css): paper is never dark, and an SVG inside a CSS
 * `url()` can't read a token. DoctorViewPage.test.tsx fails if the theme changes them.
 */
const PAPER = { tile: '#04252b', half: '#22d3ee', top: '#ffffff', face: '#04252b' }

const EYES = LOGO.eyes.map((eye) => `<circle cx='${eye.cx}' cy='${eye.cy}' r='${eye.r}' fill='${PAPER.face}'/>`).join('')

/** The mark on paper (the light background's), as an image the margin box can show: a margin box takes text and images, not elements. */
const MARK =
  `<svg xmlns='http://www.w3.org/2000/svg' width='30' height='30' viewBox='${LOGO.viewBox}'>` +
  `<rect width='${LOGO.tile.size}' height='${LOGO.tile.size}' rx='${LOGO.tile.radius}' fill='${PAPER.tile}'/>` +
  `<g transform='${LOGO.rotation}'><path d='${LOGO.top}' fill='${PAPER.top}'/><path d='${LOGO.bottom}' fill='${PAPER.half}'/>${EYES}` +
  `<path d='${LOGO.smile.d}' fill='none' stroke='${PAPER.face}' stroke-width='${LOGO.smile.width}' stroke-linecap='round'/></g></svg>`

const RULE = 'border-top: 1px solid #000; padding-top: 10px; vertical-align: top;'

/**
 * The sheet of the doctor's reading (Claude Design, «Impresión»): letter size, 56 px margins, and at the foot of every sheet a rule,
 * the mark, the family's sentence and «Página n de m», all in the bottom margin so the text never runs under them.
 */
export function printSheetCss(): string {
  return `@page { size: letter; margin: 56px 56px 96px;
  @bottom-left { content: url("data:image/svg+xml,${encodeURIComponent(MARK)}"); width: 120px; text-align: left; ${RULE} }
  @bottom-center { content: "${T.footer}"; font: 500 13px/1.35 Figtree, system-ui, sans-serif; color: #555; text-align: left; ${RULE} }
  @bottom-right { content: "${T.page} " counter(page) " de " counter(pages); font: 700 13px Figtree, system-ui, sans-serif; color: #555; width: 120px; text-align: right; ${RULE} } }`
}
