import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Logo } from '../../shared/ui/Logo'
import { FormField } from '../../shared/ui/FormField'
import { fieldBorder, fieldModal } from '../../shared/ui/formStyles'
import { Notice } from '../../shared/ui/Notice'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { MeApiError } from '../auth/api'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useLogout } from '../auth/useLogout'
import { createAccount, CreateAccountError } from '../account-signup/api'
import { AcceptanceFields } from '../legal/AcceptanceFields'
import type { LegalAcceptance } from '../legal/api'
import { useAcceptance } from '../legal/useAcceptance'
import { NAME_MAX_LENGTH, NAME_PATTERN } from '../account-signup/types'
import { acceptInvitation, declineInvitation, FamilyApiError, previewInvitation } from './api'
import { clearPendingInvitation, readPendingInvitation, savePendingInvitation, tokenFromHash } from './pendingInvitation'
import { GO_TO_FAMILY, OWNER_HAS_GUESTS } from './acceptText'
import { formatInstant, namesText, ROLE_CAN, ROLE_CANNOT } from './roles'
import { RoleChip } from './RoleChip'
import { OwnPlanNotice } from './OwnPlanNotice'
import { RenewalStep } from './RenewalStep'
import { settledOwnPlan, useOwnPlan } from './useOwnPlan'
import { renewalStepTitle, type Renewing } from './ownPlan'
import type { Account } from '../home/types'
import type { InvitationPreview, Membership } from './types'

const solid =
  'flex min-h-12 cursor-pointer items-center justify-center rounded-2xl bg-confirmed px-6 text-base font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70'
const outline =
  'flex min-h-12 cursor-pointer items-center justify-center rounded-2xl border-2 border-action px-6 text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70'

/**
 * `/familia/invitacion#<token>` (specs/032-compartir-con-familia), built from the delivered mock `referencia/Familia
 * PediTrack.dc.html` + `InvitacionTarjeta.dc.html`: what a person sees when they open an invitation — the logo on the `ink`
 * background and one card. The token is in the `#`, which a browser never sends to a server; it goes to the API only in the
 * body of a request. The route is public so the person can arrive without a session — it then asks them to log in or sign up
 * with the invited e-mail and, once in, the home brings them back (`pendingInvitation`).
 *
 * Only the account whose verified e-mail is the invited one can accept; anyone else is told how to enter with the right one. A
 * person with no PediTrack account yet gives their name and gets one with no children.
 */
export function InvitationPage() {
  const { isLoaded, isSignedIn } = useAuth()
  const [token] = useState(() => tokenFromHash(window.location.hash) || readPendingInvitation() || '')

  if (!token) {
    return (
      <Card overline="Invitación" title="Esta liga no sirve">
        <p className="text-base leading-relaxed text-body">Falta la invitación en la liga. Pídele a quien te invitó que te la envíe de nuevo.</p>
        <HomeLink />
      </Card>
    )
  }
  if (!isLoaded) return <Loading />
  if (!isSignedIn) return <SignedOut token={token} />
  return <WithSession token={token} />
}

/** The logo on the dark background and the card, in the phone or the web layout. */
function Card({ overline, title, children }: { overline: string; title: string; children: ReactNode }) {
  const desktop = useIsDesktop()
  return (
    <main
      className={`flex min-h-screen flex-col items-center bg-band ${desktop ? 'justify-center gap-8 px-12 py-16' : 'gap-7 px-5 py-10'}`}
    >
      <div className="flex items-center gap-2.5">
        <Logo size={desktop ? 44 : 40} />
        <span className={`font-black tracking-[-0.02em] text-white ${desktop ? 'text-2xl' : 'text-[22px]'}`}>
          Pedi<span className="text-bright-soft">Track</span>
        </span>
      </div>
      <div className="flex w-full max-w-[480px] flex-col gap-[18px] rounded-3xl bg-surface px-6 py-7 shadow-[0_24px_60px_rgba(0,0,0,0.3)]">
        <p className="text-xs font-extrabold tracking-[0.1em] text-action uppercase">{overline}</p>
        <h1 className="-mt-2 text-[28px] leading-[1.15] font-black tracking-[-0.03em] text-ink [text-wrap:balance]">{title}</h1>
        {children}
      </div>
    </main>
  )
}

function Loading() {
  return (
    <Card overline="Invitación" title="Invitación">
      <p className="text-base font-semibold text-action">Cargando…</p>
    </Card>
  )
}

function HomeLink() {
  return (
    <Link to="/home" className={outline}>
      Ir a PediTrack
    </Link>
  )
}

function SignedOut({ token }: { token: string }) {
  useEffect(() => savePendingInvitation(token), [token])
  return (
    <Card overline="Invitación" title="Te invitaron a una familia en PediTrack">
      <p className="text-base leading-relaxed text-body">
        Inicia sesión o crea tu cuenta con el correo al que te llegó esta liga. Con otro correo no se puede aceptar.
      </p>
      <div className="flex flex-col gap-3">
        <Link to="/login" className={solid}>
          Iniciar sesión
        </Link>
        <Link to="/signup" className={outline}>
          Crear cuenta
        </Link>
      </div>
    </Card>
  )
}

function WithSession({ token }: { token: string }) {
  const { getToken } = useAuth()
  // Back from logging in or signing up: the way back has done its job (otherwise the home would send the person here again).
  useEffect(() => clearPendingInvitation(), [])

  const preview = useQuery({
    queryKey: ['invitation-preview'],
    queryFn: async () => previewInvitation(token, await getToken()),
    retry: false,
    // The answer is read once per visit and not kept (the token is never in a cache key).
    gcTime: 0,
  })
  const account = useCurrentAccount()
  const noAccount = account.isError && account.error instanceof MeApiError && account.error.kind === 'not_found_for_session'

  if (preview.isPending) return <Loading />
  if (preview.isError) {
    const gone = preview.error instanceof FamilyApiError && preview.error.kind === 'invitation_not_found'
    if (gone) {
      return (
        <Card overline="Invitación" title="Esta liga ya no sirve">
          <p className="text-base leading-relaxed text-body">
            Puede que ya se haya usado, que haya vencido o que la hayan cancelado. Pídele a quien te invitó que te mande una nueva.
          </p>
          <HomeLink />
        </Card>
      )
    }
    return (
      <Card overline="Invitación" title="No pudimos abrir la invitación">
        <p className="text-base leading-relaxed text-body">Revisa tu conexión e intenta de nuevo.</p>
        <button type="button" onClick={() => void preview.refetch()} className={solid}>
          Reintentar
        </button>
      </Card>
    )
  }

  if (account.isPending) return <Loading />
  if (noAccount) return <CreateAccount offer={preview.data} />
  if (account.isError) {
    return (
      <Card overline="Invitación" title="No pudimos cargar tu cuenta">
        <p className="text-base leading-relaxed text-body">Revisa tu conexión e intenta de nuevo. La invitación sigue vigente.</p>
        <button type="button" onClick={() => void account.refetch()} className={solid}>
          Reintentar
        </button>
      </Card>
    )
  }
  return <Offer token={token} offer={preview.data} account={account.data} />
}

/** Why a name of the invitee's form is not accepted, or nothing. */
function nameProblem(value: string) {
  if (value.trim() === '') return 'Escribe tu nombre.'
  if (!NAME_PATTERN.test(value.trim()) || value.trim().length > NAME_MAX_LENGTH) return 'Usa solo letras, espacios, guiones o apóstrofes.'
  return undefined
}

/** What to say when the account was not created: the server's reason about the acceptance, or the connection. */
function creationFailure(error: unknown) {
  return error instanceof CreateAccountError && error.kind === 'legal_acceptance_rejected'
    ? error.message
    : 'No pudimos crear tu cuenta. Revisa tu conexión e inténtalo de nuevo.'
}

/** A person invited who has no PediTrack account yet: the minimum — their name — and an account with no children. */
function CreateAccount({ offer }: { offer: InvitationPreview }) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [touched, setTouched] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const acceptance = useAcceptance()

  const create = useMutation({
    mutationFn: async (legalAcceptance: LegalAcceptance) =>
      createAccount({ firstName: firstName.trim(), lastName: lastName.trim(), children: [], legalAcceptance }, await getToken()),
    onSuccess: (created) => queryClient.setQueryData(['accounts', 'me'], created),
    onError: (error) => {
      if (!acceptance.rejected(error)) setFailure(creationFailure(error))
    },
  })

  const firstError = touched ? nameProblem(firstName) : undefined
  const lastError = touched ? nameProblem(lastName) : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    setTouched(true)
    setFailure(null)
    // specs/111: everything missing is pointed out at once; the focus goes to the first from the top.
    const legalAcceptance = acceptance.check()
    const invalid = [firstName, lastName].findIndex((value) => nameProblem(value))
    if (invalid >= 0) {
      document.getElementById(['invitee-first-name', 'invitee-last-name'][invalid])?.focus()
      return
    }
    if (legalAcceptance) create.mutate(legalAcceptance)
  }

  return (
    <Card overline="Crear cuenta" title="¿Cómo te llamas?">
      <p className="text-base leading-relaxed text-body">Así te verá {offer.ownerName} en su familia.</p>
      <div className="flex flex-col gap-1 rounded-[14px] bg-hint px-4 py-3.5">
        <span className="text-[13px] font-bold text-ink">Tu correo</span>
        <span className="text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{offer.email}</span>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-[18px] text-left">
        <FormField id="invitee-first-name" text="Nombre" error={firstError}>
          <input id="invitee-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" aria-invalid={firstError ? true : undefined} className={`${fieldModal} ${fieldBorder(!!firstError)}`} />
        </FormField>
        <FormField id="invitee-last-name" text="Apellido" error={lastError}>
          <input id="invitee-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" aria-invalid={lastError ? true : undefined} className={`${fieldModal} ${fieldBorder(!!lastError)}`} />
        </FormField>
        {failure && <Notice tone="error">{failure}</Notice>}
        <AcceptanceFields acceptance={acceptance} />
        <button type="submit" disabled={create.isPending} className={solid}>
          {create.isPending ? 'Creando…' : 'Continuar'}
        </button>
      </form>
    </Card>
  )
}

const FALLBACK_MESSAGE = 'No pudimos completar esto. Inténtalo de nuevo.'

/** What each answer of the server says, by its kind; any other kind says the fallback. */
const MESSAGES: Record<string, string> = {
  email_mismatch: 'Esta invitación es para otro correo. Entra con el correo al que te llegó.',
  email_not_verified: 'Tu correo todavía no está verificado. Verifícalo e inténtalo de nuevo.',
  already_in_family: 'Ya perteneces a la familia de otra persona. Primero tendrías que salir de ella.',
  owner_has_guests: `${OWNER_HAS_GUESTS.title} ${OWNER_HAS_GUESTS.body}`,
  family_full: 'La familia ya tiene el máximo de personas.',
  plan_required: 'La cuenta de quien te invitó ya no tiene el plan completo, así que no se puede aceptar ahora.',
  invitation_not_found: 'Esta liga ya no sirve: se usó, venció o la cancelaron. Pídele a quien te invitó que te la envíe de nuevo.',
  account_required: 'Primero necesitas tu cuenta de PediTrack.',
}

function messageOf(error: unknown): string {
  if (!(error instanceof FamilyApiError)) return 'No pudimos completar esto. Revisa tu conexión e inténtalo de nuevo.'
  return MESSAGES[error.kind] ?? FALLBACK_MESSAGE
}

/** Where the invitation goes once it is answered: the choice about own children (specs/074) or the home. */
function destinationAfterAccept(queryClient: QueryClient, role: InvitationPreview['role']): string {
  const fresh = queryClient.getQueryData<Account>(['accounts', 'me'])
  const hasOwnChildren = fresh ? fresh.children.some((c) => (c.accountId ?? fresh.id) === fresh.id) : false
  return hasOwnChildren && (role === 'tutor' || role === 'caregiver') ? '/familia/como-seguir' : '/home'
}

/**
 * The two answers. Accepting with an own plan that renews keeps the person on the card (`renewal`, the step C of specs/096)
 * instead of navigating; every other accept goes where it always went.
 */
function useAnswers(token: string, offer: InvitationPreview, account: Account) {
  const { getToken } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [answerError, setAnswerError] = useState<string | null>(null)
  const [renewal, setRenewal] = useState<{ renewing: Renewing; to: string } | null>(null)

  const accept = useMutation<Membership, Error, void>({
    mutationFn: async () => acceptInvitation(token, await getToken()),
    onSuccess: async () => {
      clearPendingInvitation()
      // The button stays on «Aceptando…» while a subscription still being read is awaited (specs/096, R5).
      const standing = await settledOwnPlan(queryClient, account, () => getToken())
      await queryClient.invalidateQueries({ queryKey: ['accounts', 'me'] })
      await queryClient.invalidateQueries({ queryKey: ['family'] })
      const to = destinationAfterAccept(queryClient, offer.role)
      if (standing.kind === 'renewing') setRenewal({ renewing: standing, to })
      else navigate(to, { replace: true })
    },
    onError: (e) => setAnswerError(messageOf(e)),
  })
  const decline = useMutation({
    mutationFn: async () => declineInvitation(token, await getToken()),
    onSuccess: () => {
      clearPendingInvitation()
      navigate('/home', { replace: true })
    },
    onError: (e) => setAnswerError(messageOf(e)),
  })
  const finish = () => navigate(renewal?.to ?? '/home', { replace: true })
  return { accept, decline, answerError, setAnswerError, renewal, finish }
}

function WrongEmail({ offer, sessionEmail }: { offer: InvitationPreview; sessionEmail: string }) {
  const logout = useLogout()
  return (
    <Card overline="Invitación" title="Esta invitación es para otro correo">
      <p className="text-base leading-relaxed text-body">
        Entraste como <strong className="text-ink [overflow-wrap:anywhere]">{sessionEmail}</strong>. La invitación es para:
      </p>
      <p className="rounded-[14px] bg-hint px-4 py-3.5 text-[15px] font-bold text-ink [overflow-wrap:anywhere]">{offer.email}</p>
      <p className="text-base leading-relaxed text-body">Cierra sesión y vuelve a abrir la liga con ese correo.</p>
      <button type="button" onClick={() => void logout()} className={solid}>
        Cerrar sesión
      </button>
    </Card>
  )
}

/** Who invites, the role, the medical-data warning and the invited e-mail. */
function OfferSummary({ offer }: { offer: InvitationPreview }) {
  // A backend that predates the mock does not send the names (both versions are deployed for a while).
  const childNames = offer.childrenFirstNames ?? []
  const names = namesText(childNames, 'los hijos de ' + offer.ownerName)
  const count = childNames.length
  const cannot = ROLE_CANNOT[offer.role]
  return (
    <>
      <p className="-mt-1.5 text-base leading-relaxed text-body">Para ayudar a cuidar a {names}.</p>
      <div className="flex flex-col gap-2.5">
        <span className="self-start">
          <RoleChip role={offer.role} />
        </span>
        <p className="text-[15px] leading-relaxed text-body">
          <strong className="text-ink">Podrás</strong> {ROLE_CAN[offer.role]}
        </p>
        {cannot && (
          <p className="text-[15px] leading-relaxed text-body">
            <strong className="text-ink">No podrás</strong> {cannot}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5 rounded-2xl border-[1.5px] border-hint-border bg-hint p-4">
        <p className="text-[15px] font-extrabold text-ink">
          {count === 0
            ? 'Vas a ver datos médicos de menores'
            : `Vas a ver datos médicos de ${count === 1 ? 'un menor' : count === 2 ? 'dos menores' : `${count} menores`}`}
        </p>
        <p className="text-sm leading-relaxed text-body">
          {offer.ownerName} {count === 1 ? 'lo comparte' : 'los comparte'} contigo para que puedas cuidar{count === 1 ? 'lo' : 'los'}. Puedes salir de la familia cuando quieras.
        </p>
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-bold text-ink">Invitación para</span>
          <span className="text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{offer.email}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-bold text-ink">Vence</span>
          <span className="text-[15px] font-semibold text-ink">{formatInstant(offer.expiresAt)}</span>
        </div>
      </div>
    </>
  )
}

interface AnswerButtonsProps {
  canAccept: boolean
  busy: boolean
  accepting: boolean
  onAccept: () => void
  onDecline: () => void
}

/** «Aceptar» (not while the person owns a family with guests) and «Rechazar». */
function AnswerButtons({ canAccept, busy, accepting, onAccept, onDecline }: AnswerButtonsProps) {
  return (
    <div className="flex flex-wrap gap-3">
      {canAccept && (
        <button type="button" disabled={busy} onClick={onAccept} className={`${solid} flex-[1_1_160px]`}>
          {accepting ? 'Aceptando…' : 'Aceptar'}
        </button>
      )}
      <button type="button" disabled={busy} onClick={onDecline} className={`${outline} flex-[1_1_160px]`}>
        Rechazar
      </button>
    </div>
  )
}

/** What the invitation offers, and the two answers. */
function Offer({ token, offer, account }: { token: string; offer: InvitationPreview; account: Account }) {
  const answers = useAnswers(token, offer, account)
  const { accept, decline, answerError, setAnswerError, renewal } = answers
  const standing = useOwnPlan(account, offer.emailMatches)

  if (!offer.emailMatches) return <WrongEmail offer={offer} sessionEmail={account.email} />
  if (renewal) {
    return (
      <Card overline="Invitación" title={renewalStepTitle(offer.ownerName, renewal.renewing)}>
        <RenewalStep accountId={account.id} ownerName={offer.ownerName} renewing={renewal.renewing} onDone={answers.finish} />
      </Card>
    )
  }

  // Told by the preview, or by the server when another tab changed the family after the preview (specs/096).
  const blockedByGuests = offer.ownerHasGuests || (accept.error instanceof FamilyApiError && accept.error.kind === 'owner_has_guests')
  return (
    <Card overline="Invitación" title={`${offer.ownerName} te invita a su familia`}>
      <OfferSummary offer={offer} />
      {blockedByGuests ? (
        <Notice tone="info" action={{ label: GO_TO_FAMILY, to: '/familia' }}>
          <strong className="text-ink">{OWNER_HAS_GUESTS.title}</strong> {OWNER_HAS_GUESTS.body}
        </Notice>
      ) : (
        <>
          <OwnPlanNotice standing={standing} ownerName={offer.ownerName} />
          {answerError && <Notice tone="error">{answerError}</Notice>}
        </>
      )}
      <AnswerButtons
        canAccept={!blockedByGuests}
        busy={accept.isPending || decline.isPending}
        accepting={accept.isPending}
        onAccept={() => {
          setAnswerError(null)
          accept.mutate()
        }}
        onDecline={() => {
          setAnswerError(null)
          decline.mutate()
        }}
      />
    </Card>
  )
}
