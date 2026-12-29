import type { Box, CopyPlan, Size } from './types'

// The canvas work of the box reader. Runs in the browser; nothing leaves the phone.

/** Turns RGBA pixels into grays, in place; with `stretch` the darkest becomes black and the lightest white. */
export function toGray(data: Uint8ClampedArray, stretch: boolean): void {
  let low = 255
  let high = 0
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    data[i] = gray
    low = Math.min(low, gray)
    high = Math.max(high, gray)
  }
  const spread = stretch && high > low
  for (let i = 0; i < data.length; i += 4) {
    const gray = spread ? ((data[i] - low) * 255) / (high - low) : data[i]
    data[i] = data[i + 1] = data[i + 2] = gray
  }
}

/** The pixel size of an image, or null when this browser cannot show it (specs/113 R7). */
export async function sizeOf(image: Blob): Promise<Size | null> {
  try {
    const bitmap = await createImageBitmap(image)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close?.()
    return size
  } catch {
    return null
  }
}

/** A canvas of that size with the crop of the image drawn inside a margin. */
function drawCrop(bitmap: ImageBitmap, { crop, width, height, margin }: Pick<CopyPlan, 'crop' | 'width' | 'height' | 'margin'>) {
  const canvas = document.createElement('canvas')
  canvas.width = width + 2 * margin
  canvas.height = height + 2 * margin
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('no canvas')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, crop.left, crop.top, crop.width, crop.height, margin, margin, width, height)
  return { canvas, context }
}

/** Every how many pixels the color is sampled. */
const SAMPLE_STEP = 97

/** The median color of the pixels: the background, since letters are the smaller part. */
function usualColor(data: Uint8ClampedArray): string {
  const channel = (c: number) => {
    const values: number[] = []
    for (let i = c; i < data.length; i += 4 * SAMPLE_STEP) values.push(data[i])
    return values.sort((a, b) => a - b)[values.length >> 1]
  }
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`
}

/** Paints over the boxes, a pixel larger on every side, without touching the margin. */
function eraseBoxes(context: CanvasRenderingContext2D, boxes: Box[], { crop, width, height, margin }: CopyPlan) {
  context.fillStyle = usualColor(context.getImageData(margin, margin, width, height).data)
  context.save()
  context.beginPath()
  context.rect(margin, margin, width, height)
  context.clip()
  const scale = width / crop.width
  for (const box of boxes) {
    context.fillRect(margin + (box.left - crop.left) * scale - 1, margin + (box.top - crop.top) * scale - 1, box.width * scale + 2, box.height * scale + 2)
  }
  context.restore()
}

function draw(bitmap: ImageBitmap, plan: CopyPlan): HTMLCanvasElement {
  const { width, height, margin, stretch, erase } = plan
  const { canvas, context } = drawCrop(bitmap, plan)
  if (erase?.length) eraseBoxes(context, erase, plan)
  const pixels = context.getImageData(margin, margin, width, height)
  toGray(pixels.data, stretch)
  // The margin takes the color of the corner, the background of the text.
  const corner = pixels.data[0]
  context.fillStyle = `rgb(${corner}, ${corner}, ${corner})`
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.putImageData(pixels, margin, margin)
  return canvas
}

export async function grayPixels(image: Blob, crop: Box, { width, height }: Size): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(image)
  try {
    const { context } = drawCrop(bitmap, { crop, width, height, margin: 0 })
    const { data } = context.getImageData(0, 0, width, height)
    toGray(data, false)
    const grays = new Uint8Array(width * height)
    for (let i = 0; i < grays.length; i++) grays[i] = data[4 * i]
    return grays
  } finally {
    bitmap.close?.()
  }
}

/** The planned copy as a PNG. Throws when the browser cannot make it. */
export async function renderCopy(image: Blob, plan: CopyPlan): Promise<Blob> {
  const bitmap = await createImageBitmap(image)
  try {
    const canvas = draw(bitmap, plan)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('no image')
    return blob
  } finally {
    bitmap.close?.()
  }
}
