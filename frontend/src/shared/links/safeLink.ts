/**
 * The one rule for a link a parent pastes (specs/103, D1-D3), the same as the server's `httpsurl.CheckLink`: https only, no
 * user or password, no space, control or invisible character, no backslash, at most 2000 characters. It is applied before
 * saving AND before drawing a link, so what is stored is never turned into a tap without passing it again.
 */
export const MAX_LINK_LENGTH = 2000

export type ParsedLink = { ok: true; url: string; host: string } | { ok: false }

const FORBIDDEN = /[\s\p{Cc}\p{Cf}\\]/u
const HTTPS_PREFIX = /^https:\/\/[^/]/i

/** `host` is the real domain the browser would visit, in lower case, without port and already in punycode (`URL.hostname`). */
export function parseLink(raw: string): ParsedLink {
  const url = raw.trim()
  if (url === '' || url.length > MAX_LINK_LENGTH || FORBIDDEN.test(url) || !HTTPS_PREFIX.test(url)) return { ok: false }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false }
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.hostname === '') return { ok: false }
  return { ok: true, url, host: parsed.hostname }
}
