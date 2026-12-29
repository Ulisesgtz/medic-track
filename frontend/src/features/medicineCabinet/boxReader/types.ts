import type { Expires } from '../types'

// specs/113 data-model. Everything lives in memory while the form is open; nothing here is saved.

/** Pixels of the upright photo, never of the screen; always inside the photo. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

/** The upright photo, not yet with an address: what the reader works on. */
export interface LoadedPhoto extends Size {
  image: Blob
}

/** The upright photo on screen. `url` is released when it changes or the reader closes. */
export interface BoxPhoto extends LoadedPhoto {
  url: string
}

export interface DetectedWord {
  id: number
  text: string
  confidence: number
  line: number
  box: Box
}

/** Asked in this order (FR-007). */
export type Target = 'name' | 'strength' | 'expires'

export type Selection = { kind: 'words'; ids: number[] } | { kind: 'region'; box: Box }

export interface Reading {
  target: Target
  text: string
  expires?: Expires
}
