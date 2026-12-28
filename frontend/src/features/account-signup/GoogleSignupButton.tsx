import { useState } from 'react'
import { useSignIn } from '@clerk/react'
import { clerkNotice, type ClerkNotice } from '../../shared/auth/clerkMessages'
import { Notice } from '../../shared/ui/Notice'
import { LegalLinks } from '../legal/LegalLinks'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

/**
 * "o" separator and the Google button ("Registrarme con Google" in the signups,
 * "Continuar con Google" in the login). Not in the
 * mocks: the user asked for it. Uses `signIn.sso()` (not a separate sign-up
 * call) because Clerk decides whether this Google account is new or
 * returning — SsoCallbackPage (`/sso-callback`) is where that gets sorted
 * out (specs/008-autenticacion-cuenta, research.md punto 1).
 *
 * It asks for no box (specs/111): an account is only created afterwards, in «Ya casi terminas», which does. `legalAsPage` for a
 * screen with nothing typed to lose.
 */
export function GoogleSignupButton({ label = 'Registrarme con Google', legalAsPage = false }: { label?: string; legalAsPage?: boolean }) {
  const { signIn } = useSignIn()
  const [error, setError] = useState<ClerkNotice | null>(null)

  async function handleClick() {
    if (!signIn) return
    setError(null)
    // A previous click that didn't finish (the tutor cancelled on Google's consent
    // screen, or just came back) leaves a stale, unverified oauth_google attempt on
    // signIn — Clerk then treats a new sso() call as a no-op instead of redirecting
    // again. Always start from a clean attempt.
    await signIn.reset()
    const { error: ssoError } = await signIn.sso({
      strategy: 'oauth_google',
      redirectCallbackUrl: '/sso-callback',
      redirectUrl: '/home',
    })
    if (ssoError) {
      setError(clerkNotice(ssoError, 'No se pudo continuar con Google. Intenta de nuevo.'))
    }
    // On success the browser is already navigating to Google — nothing else to do here.
  }

  return (
    <>
      <div className="flex items-center gap-4 text-[13px] font-semibold text-placeholder">
        <span className="h-px flex-1 bg-field-border" aria-hidden="true" />o<span className="h-px flex-1 bg-field-border" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-field-border bg-surface py-3.5 text-base font-extrabold text-ink transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
        >
          <GoogleIcon />
          {label}
        </button>
        <LegalLinks asPage={legalAsPage} />
        {error && (
          <Notice tone={error.tone} action={error.action}>
            {error.message}
          </Notice>
        )}
      </div>
    </>
  )
}
