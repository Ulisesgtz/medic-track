const card = 'rounded-2xl border border-line bg-surface'

/** The classes of the chart's card: one place for the block and its parts. */
export const chartCard = card
export const cardClassOf = (desktop: boolean) => `${card} flex flex-col ${desktop ? 'gap-4 p-6' : 'gap-3 p-4'}`
