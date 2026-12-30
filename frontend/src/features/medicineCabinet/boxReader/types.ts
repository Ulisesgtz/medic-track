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

/** The engine's page segmentation modes (tesseract's PSM numbers), kept here so the library stays in its own chunk. */
export const PAGE_MODE = { sparseText: '11', singleLine: '7', singleWord: '8', singleBlock: '6' } as const

export type PageMode = (typeof PAGE_MODE)[keyof typeof PAGE_MODE]

export interface OcrWordBox {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

export interface OcrBlock {
  paragraphs: { lines: { words: OcrWordBox[] }[] }[]
}

export interface Recognition {
  text: string
  confidence: number
  blocks: OcrBlock[] | null
}

/** A part of an image drawn in grays at a size, with a margin around; `stretch` also spreads the contrast. */
export interface CopyPlan {
  crop: Box
  width: number
  height: number
  margin: number
  stretch: boolean
  /** Parts of the photo (in its pixels) painted over with the crop's usual color. */
  erase?: Box[]
}

/** What detecting and reading need from outside: the canvas and the engine. */
export interface ReaderDeps {
  render: (image: Blob, plan: CopyPlan) => Promise<Blob>
  recognize: (image: Blob, mode: PageMode) => Promise<Recognition>
}

/** Reading a marked zone also looks at its pixels. */
export interface ZoneDeps extends ReaderDeps {
  /** The grays of a part of the image drawn at a size, one byte per pixel. */
  grays: (image: Blob, crop: Box, size: Size) => Promise<Uint8Array>
}
