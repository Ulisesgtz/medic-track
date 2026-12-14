import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect } from './helpers'

/**
 * Automatic accessibility pass (axe, WCAG 2.0/2.1 A and AA) over the screen the page is on.
 * Fails only with `serious` or `critical` impact. The message gives the rule, the impact and the selectors —
 * never the page's text. `exclude` is for justified cases only: say why next to the call. `disableRules` switches off named axe rules for this scan only (narrower than `exclude`).
 */
export async function expectNoA11yViolations(page: Page, label: string, { exclude = [], disableRules = [] }: { exclude?: string[]; disableRules?: string[] } = {}) {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  if (disableRules.length) builder = builder.disableRules(disableRules)
  for (const selector of exclude) builder = builder.exclude(selector)
  const results = await builder.analyze()
  const found = results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id} [${violation.impact}]: ${violation.nodes.map((node) => node.target.join(' ') + (process.env.A11Y_DEBUG ? ` <<${node.html.slice(0, 300)}>> ${node.any.map((c) => c.message).join(';')}` : '')).join(' | ')}`)
  expect.soft(found, `${label}: accessibility violations`).toEqual([])
}
