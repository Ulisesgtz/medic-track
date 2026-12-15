/**
 * Accessible name of a dose's toggle chip. Unmarked it is the fixed name; marked it adds the visible text (without the tick) so the
 * name contains the label (WCAG 2.5.3): «Marcar Amoxicilina de las 08:00, 12:07». The state itself stays in `aria-pressed`.
 */
export const markedName = (label: string, visible: string | null): string => (visible === null ? label : `${label}, ${visible}`)
