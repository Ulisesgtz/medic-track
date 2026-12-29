// Los seis personajes de la familia (spec 112, data-model.md; trazos de referencia/AppMarca.dc.html). El aspecto se define una
// sola vez aquí; ninguna página lo cambia (FR-006). Los colores son clases de tokens.

export type CharacterId = 'abuela' | 'papa' | 'mama' | 'sofia' | 'mateo' | 'leo'

export interface Character {
  /** Alto del cuerpo (sin la base redonda) y alto del lienzo, que arranca 24 unidades arriba de la cabeza. */
  body: number
  height: number
  skin: 'fill-skin-1' | 'fill-skin-2' | 'fill-skin-3'
  hair: 'fill-hair-1' | 'fill-hair-2' | 'fill-hair-3'
  clothes: 'fill-ink' | 'fill-confirmed' | 'fill-med-3' | 'fill-med-2' | 'fill-action' | 'fill-med-4'
  /** El pelo sobre la cabeza (el rizo del bebé es una línea, no una mancha). */
  hairShape: string
  curl?: true
  /** Lo que va detrás de la cabeza: el chongo o los dos chongos. */
  buns?: ReadonlyArray<{ cx: number; cy: number; r: number }>
  extra?: 'glasses' | 'mustache'
}

const FRINGE = 'M0 54V50a50 50 0 0 1 100 0v4C88 50 80 34 64 27 46 38 20 38 0 54z'
const SHORT = 'M0 50a50 50 0 0 1 100 0v3H0z'

export const CHARACTERS: Record<CharacterId, Character> = {
  abuela: { body: 180, height: 254, skin: 'fill-skin-1', hair: 'fill-hair-3', clothes: 'fill-ink', hairShape: FRINGE, buns: [{ cx: 50, cy: -4, r: 17 }], extra: 'glasses' },
  papa: { body: 220, height: 294, skin: 'fill-skin-3', hair: 'fill-hair-2', clothes: 'fill-confirmed', hairShape: FRINGE, extra: 'mustache' },
  mama: {
    body: 200,
    height: 274,
    skin: 'fill-skin-2',
    hair: 'fill-hair-1',
    clothes: 'fill-med-3',
    hairShape: 'M0 92V50a50 50 0 0 1 100 0v42H89V60C74 56 56 44 50 26 44 44 26 56 11 60v32z',
  },
  sofia: {
    body: 140,
    height: 214,
    skin: 'fill-skin-2',
    hair: 'fill-hair-1',
    clothes: 'fill-med-2',
    hairShape: SHORT,
    buns: [
      { cx: -5, cy: 50, r: 14 },
      { cx: 105, cy: 50, r: 14 },
    ],
  },
  mateo: { body: 115, height: 189, skin: 'fill-skin-3', hair: 'fill-hair-2', clothes: 'fill-action', hairShape: SHORT },
  leo: { body: 95, height: 169, skin: 'fill-skin-1', hair: 'fill-hair-1', clothes: 'fill-med-4', hairShape: 'M50 2c-14-10-2-24 8-16 7 6-2 14-8 9', curl: true },
}
