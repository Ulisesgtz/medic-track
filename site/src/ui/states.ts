/**
 * Lo que un botón muestra al pasar el cursor y al presionarlo; en reposo no cambia nada. Tailwind solo aplica `hover:` donde hay
 * cursor, así que en el teléfono la respuesta es la de `active:`. El encogimiento respeta «reducir movimiento».
 */
const PRESS = 'transition duration-200 motion-safe:active:scale-[0.98]'

/** Sobre fondo claro o celeste. */
export const SOLID_STATES = `${PRESS} hover:bg-ink-soft active:bg-ink-soft`
export const OUTLINE_STATES = `${PRESS} hover:bg-hint active:bg-hint-edge`
/** Sobre tinta. */
export const INK_SOLID_STATES = `${PRESS} hover:bg-bright-soft active:bg-bright-soft`
export const INK_OUTLINE_STATES = `${PRESS} hover:bg-ink-soft active:bg-ink-soft`
/** Un enlace no es una superficie: cambia su subrayado, y al presionarlo se oscurece. */
export const LINK_STATES = 'transition-colors duration-200 hover:underline active:text-ink-soft active:underline underline-offset-[5px]'
