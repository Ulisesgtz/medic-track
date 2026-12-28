import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { useAuth, useSignUp } from '@clerk/react'
import { clerkNotice, type ClerkNotice } from '../../shared/auth/clerkMessages'
import { useCountries, useStates } from '../../shared/catalog/useCatalog'
import type { LegalAcceptance } from '../legal/api'
import { isOutdated } from '../legal/acceptance'
import { useAcceptance } from '../legal/useAcceptance'
import { CreateAccountError, type CreateAccountPayload } from './api'
import { emptyChild, type AccountSignupFormValues } from './types'
import { useAccountSignup } from './useAccountSignup'

// The password never reaches PediTrack's own backend (FR-010) — Clerk is
// the only one who ever sees it (signUp.password() below). `email` also
// stops being part of the payload: the backend takes it from the same
// Clerk session, never from client input (specs/008-autenticacion-cuenta,
// research.md punto 6).
function toPayload(values: AccountSignupFormValues, legalAcceptance: LegalAcceptance): CreateAccountPayload {
  return {
    legalAcceptance,
    firstName: values.firstName,
    lastName: values.lastName,
    countryCode: values.countryCode || undefined,
    stateCode: values.stateCode || undefined,
    children: values.children.map((c) => ({
      firstName: c.firstName,
      lastName: c.lastName,
      birthDate: c.birthDate,
      height: c.height ? Number(c.height) : undefined,
      weight: c.weight ? Number(c.weight) : undefined,
    })),
  }
}

const GENERIC_CLERK_ERROR = 'No se pudo crear tu cuenta. Intenta de nuevo.'
const INVALID_CODE_ERROR = 'El código no es correcto. Revisa tu correo e intenta de nuevo.'
const GENERIC_SAVE_ERROR = 'Ocurrió un error al guardar la cuenta. Intenta de nuevo.'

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
 * finished, submitting again only repeats the POST (`sessionReady`).
 *
 * The three boxes (specs/111) are checked before Clerk is called. If the server refuses the acceptance after the code step, the form
 * comes back with what was typed.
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

  const createAccount = useCallback(
    (payload: CreateAccountPayload, token: string | null) =>
      mutate(
        { payload, token },
        {
          onError: (error) => {
            // The boxes live in the form, not in the code step.
            const refused = rejected(error) || (error as Partial<CreateAccountError>).kind === 'legal_acceptance_rejected'
            if (!refused) return
            setAttempt(0)
            setStep('form')
          },
        },
      ),
    [mutate, rejected],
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
        createAccount(payload, await getToken())
        setIsClerkPending(false)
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
  }, [signUp, status, attempt, flow, pendingPayload, createAccount, getToken])

  const onValid = async (values: AccountSignupFormValues) => {
    const legalAcceptance = acceptance.check()
    if (!signUp || !legalAcceptance) return
    setClerkError(null)
    setIsClerkPending(true)

    if (sessionReady) {
      // A previous submit already got Clerk's session; only PediTrack's own POST failed.
      createAccount(toPayload(values, legalAcceptance), await getToken())
      setIsClerkPending(false)
      return
    }

    setFlow((n) => n + 1)
    const { error } = await signUp.password({ emailAddress: values.email, password: values.password })
    if (error) {
      setClerkError(clerkNotice(error, GENERIC_CLERK_ERROR))
      setIsClerkPending(false)
      return
    }
    setPendingPayload(toPayload(values, legalAcceptance))
    setAttempt((n) => n + 1)
  }
  // With other fields wrong, the missing boxes are pointed out at the same time.
  const onSubmit = handleSubmit(onValid, () => void acceptance.check())

  async function onSubmitCode(event: FormEvent) {
    event.preventDefault()
    if (!signUp || !pendingPayload) return
    setClerkError(null)
    setIsClerkPending(true)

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
  let serverNotice: ClerkNotice | null = clerkError
  // A changed version is told next to the boxes (specs/111).
  if (!serverNotice && signup.isError && !isOutdated(signup.error)) {
    const message =
      signup.error instanceof CreateAccountError
        ? signup.error.kind === 'email_already_exists'
          ? 'Este correo ya está en uso.'
          : (signup.error.message ?? GENERIC_SAVE_ERROR)
        : GENERIC_SAVE_ERROR
    serverNotice = { tone: 'error', message }
  }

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
