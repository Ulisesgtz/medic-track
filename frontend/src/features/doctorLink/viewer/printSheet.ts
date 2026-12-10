import { DL } from '../doctorLinkText'

const T = DL.viewer

/** The mark on paper (the light tile), as an image the margin box can show: a margin box takes text and images, not elements. */
const MARK =
  "<svg xmlns='http://www.w3.org/2000/svg' width='30' height='30' viewBox='0 0 64 64'><defs><clipPath id='c'><rect x='21' y='5' width='22' height='54' rx='11'/></clipPath></defs>" +
  "<rect width='64' height='64' rx='15' fill='#0e7490'/><g transform='rotate(-45 32 32)' clip-path='url(#c)'><rect x='21' y='5' width='22' height='54' fill='#fff'/>" +
  "<rect x='21' y='32' width='22' height='27' fill='#047857'/><rect x='21' y='30.6' width='22' height='2.8' fill='#0e7490'/></g></svg>"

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
