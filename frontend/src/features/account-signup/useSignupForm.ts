import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { useAuth, useSignUp } from '@clerk/react'
import { clerkNotice, type ClerkNotice } from '../../shared/auth/clerkMessages'
import { useCountries, useStates } from '../../shared/catalog/useCatalog'
import { useLogout } from '../auth/useLogout'
import { isOutdated } from '../legal/acceptance'
import { useAcceptance } from '../legal/useAcceptance'
import { CreateAccountError, type CreateAccountPayload } from './api'
import { toSignupPayload } from './payload'
import { emptyChild, type AccountSignupFormValues } from './types'
import { useAccountSignup } from './useAccountSignup'

const GENERIC_CLERK_ERROR = 'No se pudo crear tu cuenta. Intenta de nuevo.'
const INVALID_CODE_ERROR = 'El código no es correcto. Revisa tu correo e intenta de nuevo.'
const GENERIC_SAVE_ERROR = 'Ocurrió un error al guardar la cuenta. Intenta de nuevo.'

const EMAIL_IN_USE_ERROR = 'Este correo ya está en uso. Cierra sesión para entrar con otra cuenta o registrarte con otro correo.'

/** The refusals that only changing what was typed can fix: the form comes back. The rest are retried where the tutor is. */
const FIXED_IN_THE_FORM = new Set<string | undefined>([
  'legal_version_outdated',
  'legal_acceptance_rejected',
  'validation_error',
  'freemium_child_limit_exceeded',
] satisfies CreateAccountError['kind'][])

/**
 * The message for a `POST /accounts` the server refused. A changed version is told next to the boxes instead (specs/111).
 * The email is the one of the session Clerk just opened, so the only way out of "already in use" is closing it.
 */
function saveNotice(error: unknown, logout: () => Promise<void>): ClerkNotice | null {
  if (!error || isOutdated(error)) return null
  if (!(error instanceof CreateAccountError)) return { tone: 'error', message: GENERIC_SAVE_ERROR }
  if (error.kind === 'email_already_exists') {
    return { tone: 'error', message: EMAIL_IN_USE_ERROR, action: { label: 'Cerrar sesión', onClick: () => void logout() } }
  }
  return { tone: 'error', message: error.message ?? GENERIC_SAVE_ERROR }
}

/**
 * The signup form's state and submit flow, shared by the phone and the web
 * designs (which only differ in how they draw it): the fields, validation,
 * the catalog, and — new in specs/008-autenticacion-cuenta — completing the
 * sign-up with Clerk (correo+contraseña) before creating the PediTrack
 * account itself. Google sign-up is a separate entry point
 * (GoogleSignupButton → SsoCallbackPage), not part of this form's submit.
 *
 * Flow: `signUp.password(...)` → if Clerk still needs to verify the email
 * (`step` becomes `'verify-email'`), the caller renders a one-field form for
 * the code Clerk emailed, submitted via `onSubmitCode`; once the sign-up is
 * `'complete'` (with or without that extra step), `signUp.finalize()`
 * activates the session and only then does `POST /accounts` run, with that
 * session's token. The status is *reacted to* on each render (the `attempt`
 * counter), never read right after an `await` — the hook hands out a new
 * snapshot on the next render. If `POST /accounts` fails after Clerk
 * finished, submitting again (the form or the code step) only repeats the
 * POST (`sessionReady`).
 *
 * The three boxes (specs/111) are checked before Clerk is called. If the server refuses something only the form can fix
 * (`FIXED_IN_THE_FORM`) after the code step, the form comes back with what was typed.
 */
export function useSignupForm() {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<AccountSignupFormValues>({
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      countryCode: '',
      stateCode: '',
      children: [emptyChild],
    },
  })

  const countryCode = useWatch({ control, name: 'countryCode' })
  const password = useWatch({ control, name: 'password' })
  const { data: countries } = useCountries()
  const { data: states } = useStates(countryCode || undefined)

  const { signUp } = useSignUp()
  const { getToken } = useAuth()
  const logout = useLogout()
  const signup = useAccountSignup()
  const navigate = useNavigate()
  const acceptance = useAcceptance()
  const { rejected } = acceptance

  const [step, setStep] = useState<'form' | 'verify-email'>('form')
  const [pendingPayload, setPendingPayload] = useState<CreateAccountPayload | null>(null)
  const [code, setCode] = useState('')
  const [isClerkPending, setIsClerkPending] = useState(false)
  const [clerkError, setClerkError] = useState<ClerkNotice | null>(null)
  // Clerk is done (session active) but POST /accounts may still have to be retried: a retry must
  // skip Clerk, whose sign-up can't be run twice.
  const [sessionReady, setSessionReady] = useState(false)
  // Bumped every time a Clerk step succeeded, so the effect below re-reads `signUp.status`; 0 = idle.
  const [attempt, setAttempt] = useState(0)
  // Each submit starts a new flow; the refs remember which flow already sent its code / finalized.
  const [flow, setFlow] = useState(0)
  const codeRequestedFlow = useRef(0)
  const finalizedFlow = useRef(0)

  const status = signUp?.status
  const { mutate } = signup

  // The only place that sends `POST /accounts`, with the token of the session Clerk opened.
  const createAccount = useCallback(
    async (payload: CreateAccountPayload) => {
      try {
        const token = await getToken()
        mutate(
          { payload, token },
          {
            onError: (error) => {
              rejected(error)
              if (!FIXED_IN_THE_FORM.has((error as Partial<CreateAccountError>).kind)) return
              setAttempt(0)
              setStep('form')
            },
          },
        )
      } catch {
        // Without a connection Clerk can't give the token.
        setClerkError({ tone: 'error', message: GENERIC_SAVE_ERROR })
      } finally {
        setIsClerkPending(false)
      }
    },
    [getToken, mutate, rejected],
  )

  useEffect(() => {
    if (!signUp || attempt === 0 || !pendingPayload) return
    const payload = pendingPayload

    function fail(error: Parameters<typeof clerkNotice>[0]) {
      setClerkError(clerkNotice(error, GENERIC_CLERK_ERROR))
      setIsClerkPending(false)
      setAttempt(0)
    }

    async function react() {
      if (!signUp) return
      if (status === 'complete') {
        if (finalizedFlow.current === flow) return
        finalizedFlow.current = flow
        const { error } = await signUp.finalize()
        if (error) {
          finalizedFlow.current = 0
          fail(error)
          return
        }
        setSessionReady(true)
        await createAccount(payload)
        return
      }
      // Not complete yet: Clerk wants the email verified first.
      if (codeRequestedFlow.current === flow) return
      codeRequestedFlow.current = flow
      const sent = await signUp.verifications.sendEmailCode()
      if (sent.error) {
        codeRequestedFlow.current = 0
        fail(sent.error)
        return
      }
      setStep('verify-email')
      setIsClerkPending(false)
    }
    void react()
  }, [signUp, status, attempt, flow, pendingPayload, createAccount])

  const onValid = async (values: AccountSignupFormValues) => {
    const legalAcceptance = acceptance.check()
    if (!signUp || !legalAcceptance) return
    setClerkError(null)
    setIsClerkPending(true)

    if (sessionReady) {
      // A previous submit already got Clerk's session; only PediTrack's own POST failed.
      await createAccount(toSignupPayload(values, legalAcceptance))
      return
    }

    setFlow((n) => n + 1)
    const { error } = await signUp.password({ emailAddress: values.email, password: values.password })
    if (error) {
      setClerkError(clerkNotice(error, GENERIC_CLERK_ERROR))
      setIsClerkPending(false)
      return
    }
    setPendingPayload(toSignupPayload(values, legalAcceptance))
    setAttempt((n) => n + 1)
  }
  // With other fields wrong, the missing boxes are pointed out at the same time.
  const onSubmit = handleSubmit(onValid, () => void acceptance.check())

  async function onSubmitCode(event: FormEvent) {
    event.preventDefault()
    if (!signUp || !pendingPayload) return
    setClerkError(null)
    setIsClerkPending(true)

    // The code is already used: only PediTrack's own POST is left.
    if (sessionReady) {
      await createAccount(pendingPayload)
      return
    }

    const { error } = await signUp.verifications.verifyEmailCode({ code })
    if (error) {
      setClerkError(clerkNotice(error, INVALID_CODE_ERROR))
      setIsClerkPending(false)
      return
    }
    // The status turns 'complete' on the next render; the effect above finalizes.
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    if (signup.isSuccess) {
      navigate('/home')
    }
  }, [signup.isSuccess, navigate])

  // The message under the button for a server rejection. The generic fallback
  // is the only feedback path for server-side rules with no client-side
  // equivalent — don't remove it.
  const serverNotice = clerkError ?? saveNotice(signup.error, logout)

  return {
    acceptance,
    register,
    setValue,
    errors,
    onSubmit,
    countryCode,
    password,
    countries,
    states,
    isPending: isClerkPending || signup.isPending,
    serverNotice,
    step,
    code,
    setCode,
    onSubmitCode,
  }
}

export type SignupForm = ReturnType<typeof useSignupForm>
