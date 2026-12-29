import type { Account } from '../home/types'

// specs/111: when the app asks to accept, without React.

/** An account that owes an acceptance. Without `legal` (an API or a saved copy from before this spec) nothing is owed. */
export const isAcceptancePending = (account: Pick<Account, 'legal'> | undefined) =>
  !!account?.legal && account.legal.status !== 'accepted'

// research.md R5: reading the documents, leaving, signing in or up, and the screens that are not the parents' session.
const EXEMPT = new Set([
  '/terminos',
  '/aviso-de-privacidad',
  '/cuenta/eliminar',
  '/signup',
  '/registro/completar',
  '/sso-callback',
  '/login',
  '/recuperar-contrasena',
  '/toma',
  '/hijo',
  '/medico',
])

/** Where the request never covers the screen. */
export function isExemptPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  return path === '' || EXEMPT.has(path) || path.startsWith('/hijo/')
}
