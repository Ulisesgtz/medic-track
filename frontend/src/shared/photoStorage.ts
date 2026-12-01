// specs/084: the photos live in a bucket. When it does not answer, saving says so with these words and keeps what was typed
// and the photo that was chosen; viewing a photo that cannot be fetched says so in place of it. Neutral wording: nothing is
// wrong with what the parent registered (Principio I), the storage just did not respond.

/** The `error` the API answers with (503) when the photo storage did not respond. */
export const PHOTO_STORAGE_ERROR = 'photo_storage_unavailable'

export const PHOTO_STORAGE_TEXT = {
  save: 'No se pudo guardar. Intenta de nuevo.',
  load: 'No se pudo cargar la foto.',
} as const
