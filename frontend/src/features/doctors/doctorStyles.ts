// specs/099: the classes of the directory screens, drawn as the delivered design.

export const card = 'rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'

/** The design's field: 48 px, 14 px radius, a 1.5 px `field-edge` border (the mock's 1 px slate-400 is 2.6:1; deviation 8). */
const fieldShape = 'min-h-12 w-full min-w-0 rounded-[14px] bg-surface px-3.5 text-base text-ink placeholder:text-calendar-muted focus:outline-none'
export const fieldDoctor = `${fieldShape} border-[1.5px] border-field-edge focus:border-2 focus:border-ink`

/**
 * How an invalid field and its error look: the `error` red of the token, bold and a 2 px border (ink while focused, so the
 * focus shows), like the other forms
 * of the app (deviation 1, the owner chose red on 2026-12-07). One place, so changing the rule changes every screen of the
 * directory at once.
 */
export const fieldInvalid = `${fieldShape} border-2 border-error focus:border-ink`

/** The whole class of a field: the invalid one replaces the normal border (never both: the CSS order would decide). */
export const fieldClass = (invalid: boolean) => (invalid ? fieldInvalid : fieldDoctor)
export const errorStyle = 'text-[14px] font-extrabold text-error'
