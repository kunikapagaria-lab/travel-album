/**
 * Text out of a photo or screenshot of a ticket, read on this device (spec 0021).
 * The reader (Tesseract, open source) is loaded only when used, and its files are
 * served from this site under /ocr/, so nothing is sent anywhere.
 */

/** Photos from a phone are huge; this is plenty to read print and keeps it quick. */
const MAX_SIDE = 2200

/** The picture scaled down, in grey with the contrast stretched, which helps small print. */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No canvas')
  ctx.filter = 'grayscale(1) contrast(1.25)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No image'))), 'image/png'),
  )
}

/** The text of a picture, line by line. `onProgress` gets 0 to 1. */
export async function imageText(file: File, onProgress?: (done: number) => void): Promise<string> {
  const [{ createWorker }, image] = await Promise.all([import('tesseract.js'), prepare(file)])
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    gzip: true,
    cacheMethod: 'none',
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress)
    },
  })
  try {
    const { data } = await worker.recognize(image)
    return data.text
  } finally {
    await worker.terminate()
  }
}
