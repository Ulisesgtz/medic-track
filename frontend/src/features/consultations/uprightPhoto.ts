/** The longest side the OCR reads: sharp enough for small print, under iOS Safari's canvas limit (~16.7 MP) even for a 24 MP shot. */
export const MAX_OCR_SIDE = 3000
const JPEG_QUALITY = 0.92

/**
 * The photo as the OCR should read it. An iPhone saves a photo lying on its side plus an EXIF orientation tag, and
 * tesseract.js reads the raw bytes, so it sees sideways text and finds nothing. `createImageBitmap` applies the tag, so
 * drawing it on a canvas gives upright pixels. Runs in the browser; nothing leaves the phone.
 *
 * Never throws: when anything fails (no decoder, no canvas) the original file is returned, as before.
 */
export async function uprightForOcr(file: File): Promise<Blob | File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_OCR_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close?.()
      return file
    }
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    return blob ?? file
  } catch {
    return file
  }
}
