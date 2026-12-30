import { describe, expect, it } from 'vitest'

// specs/112, FR-022 and SC-005: no file in use, in the app, the site or the invitation e-mail, keeps the previous logo or writes the name in
// two colors. Test files are left out: they may name what they forbid (this one included).
const files = import.meta.glob(
  [
    '../../**/*.{ts,tsx,css}',
    '../../../public/**/*.{svg,html,js,webmanifest}',
    '../../../index.html',
    '../../../../site/src/**/*.{ts,tsx,css}',
    '../../../../site/public/**/*.{svg,html}',
    '../../../../backend/internal/family/invitation_email.html',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

const OLD_LOGO = [/rotate\(-45 32 32\)/, /M21 32V16a11/, /Pedi\s*(<\/span>\s*)?<span/]

const offenders = (sources: Record<string, string>) =>
  Object.entries(sources)
    .filter(([path]) => !/\.test\./.test(path))
    .flatMap(([path, source]) => OLD_LOGO.filter((old) => old.test(source)).map((old) => `${path}: ${old.source}`))

describe('the previous logo is gone', () => {
  it('looks at the app, the site and the e-mail', () => {
    const paths = Object.keys(files)
    for (const part of ['public/favicon.svg', 'site/src/ui/Logo.tsx', 'site/public/favicon.svg', 'invitation_email.html', 'Logo.tsx']) {
      expect(paths.some((path) => path.endsWith(part)), part).toBe(true)
    }
  })

  it('no file in use draws the old capsule or writes the name in two colors', () => {
    expect(offenders(files)).toEqual([])
  })

  it('the guard sees each of the old forms', () => {
    const sample = {
      'a.svg': '<g transform="rotate(-45 32 32)">',
      'b.svg': '<path d="M21 32V16a11 11 0 0 1 22 0v16z"/>',
      'c.tsx': 'Pedi<span className="text-bright-soft">Track</span>',
      'd.html': '<span style="color:#fff;">Pedi</span><span>Track</span>',
      'e.tsx': 'PediTrack',
    }
    expect(offenders(sample)).toHaveLength(4)
  })
})
