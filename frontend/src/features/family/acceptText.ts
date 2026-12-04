/**
 * Texts of the invitation screen about the person's own plan and about owning a family (specs/096-familia-doble-cobro,
 * `contracts/ui.md`). Neutral and informative: no pressure, no guilt, no sales words. `acceptText.test.ts` watches the wording.
 * Dates arrive already formatted (the screen formats them like Planes does).
 */

export interface Message {
  title: string
  body: string
}

/** A. Before accepting, with a subscription that renews. */
export function renewingBefore(ownerName: string, renewalDate: string): Message {
  return {
    title: 'Tu plan propio sigue activo.',
    body: `Se renueva el ${renewalDate} y se cobra como siempre. La familia de ${ownerName} ya incluye el plan completo para ti. Después de aceptar puedes cancelar tu renovación.`,
  }
}

/** A2. Before accepting, with a plan given by hand. */
export function manualBefore(ownerName: string): string {
  return `La familia de ${ownerName} incluye el plan completo para ti.`
}

/** B. The person owns a family with people or pending invitations: they can't accept until those are dealt with. */
export const OWNER_HAS_GUESTS: Message = {
  title: 'Antes de unirte a otra familia,',
  body: 'quita a las personas de tu familia y cancela tus invitaciones pendientes. Así nadie pierde el acceso sin saberlo.',
}

export const GO_TO_FAMILY = 'Ir a Familia'

/** C. After accepting, with a subscription that renews. */
export function renewingAfter(ownerName: string, renewalDate: string): Message {
  return {
    title: `Ya eres parte de la familia de ${ownerName}.`,
    body: `Tu plan propio se renueva el ${renewalDate}. Si cancelas la renovación, lo conservas hasta esa fecha y no se vuelve a cobrar. No hay reembolso de lo ya pagado.`,
  }
}

export const CANCEL_RENEWAL = 'Cancelar mi renovación'
export const NOT_NOW = 'Ahora no'
export const CONTINUE = 'Continuar'

/** After canceling the renewal from the invitation. */
export function renewalCanceled(paidThroughDate: string): string {
  return `Listo: tu renovación quedó cancelada. Conservas tu plan hasta el ${paidThroughDate}.`
}

/** Shown with the error of canceling, which Planes words. */
export const CANCEL_LATER_NOTE = 'También puedes hacerlo después en Planes.'
