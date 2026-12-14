import { FormField as Field } from '../../shared/ui/FormField'
import { fieldAuth } from '../../shared/ui/formStyles'
import { Notice } from '../../shared/ui/Notice'
import type { SignupForm } from './useSignupForm'

const codeField = `${fieldAuth} border-field-border`

/**
 * The step between submitting the signup form and actually creating the
 * PediTrack account (specs/008-autenticacion-cuenta, Historia 1): Clerk
 * emailed a code to verify the address just entered, and this is the only
 * thing left standing between the tutor and `/home`. Not in either mock
 * (spec 007 didn't anticipate real authentication) — styled to match the
 * rest of the signup form (`design-tokens.md`) rather than invent a new look.
 */
export function EmailCodeStep({ form }: { form: SignupForm }) {
  const { code, setCode, onSubmitCode, isPending, serverNotice } = form

  return (
    <form onSubmit={onSubmitCode} noValidate className="flex w-full max-w-[520px] flex-col gap-6">
      <div>
        <h2 className="text-3xl font-black tracking-tight text-ink">Verifica tu correo</h2>
        <p className="mt-2 text-base text-muted">
          Te enviamos un código a tu correo. Escríbelo aquí para terminar de crear tu cuenta.
        </p>
      </div>

      <Field id="email-code" text="Código de verificación">
        <input
          id="email-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          size={1}
          placeholder="123456"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className={codeField}
        />
      </Field>

      {serverNotice && (
        <Notice tone={serverNotice.tone} action={serverNotice.action}>
          {serverNotice.message}
        </Notice>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="min-h-11 cursor-pointer rounded-2xl bg-confirmed py-4 text-base font-extrabold text-white transition-colors hover:bg-confirmed-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? 'Verificando…' : 'Verificar código'}
      </button>
    </form>
  )
}
