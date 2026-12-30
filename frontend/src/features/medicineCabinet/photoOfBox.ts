// specs/113: which photo the form's box shows, and its thumbnail. Pure.

export type PhotoKind = 'none' | 'new' | 'unopenable' | 'saved'

interface Sources {
  /** A file is chosen in this form, and this browser can show it. */
  file: boolean
  readable: boolean
  preview: string | null
  /** The medicine has a saved photo that was not removed. */
  hasSaved: boolean
  savedBase64: string | undefined
}

/** Which photo the box shows, and its thumbnail. */
export function photoOfBox({ file, readable, preview, hasSaved, savedBase64 }: Sources): { kind: PhotoKind; src: string | null } {
  if (file) return readable ? { kind: 'new', src: preview } : { kind: 'unopenable', src: null }
  if (!hasSaved) return { kind: 'none', src: null }
  return { kind: 'saved', src: savedBase64 ? `data:image/jpeg;base64,${savedBase64}` : null }
}
