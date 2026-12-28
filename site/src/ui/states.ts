/**
 * Lo que un botón muestra al pasar el cursor y al presionarlo; en reposo no cambia nada. Tailwind solo aplica `hover:` donde hay
 * cursor, así que en el teléfono la respuesta es la de `active:`. El encogimiento respeta «reducir movimiento».
 */
const PRESS = 'transition duration-200 motion-safe:active:scale-[0.98]'

export const SOLID_STATES = `${PRESS} hover:bg-confirmed-hover active:bg-confirmed-hover`
export const OUTLINE_STATES = `${PRESS} hover:bg-hint active:bg-hint-edge`
/** Un enlace no es una superficie: se subraya, y al presionarlo se oscurece. */
export const LINK_STATES = 'transition-colors duration-200 hover:underline active:text-ink-soft active:underline underline-offset-4'
