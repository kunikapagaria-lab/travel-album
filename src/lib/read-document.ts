/**
 * The text of a ticket or itinerary file, read on this device: a PDF with text
 * is read directly (spec 0019); a photo, a screenshot, or a PDF that is only
 * pictures goes through the text reader (spec 0021).
 */

export interface DocumentText {
  text: string
  /** True when the text came from reading a picture, so letters may be wrong. */
  fromPicture: boolean
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export async function readDocument(
  file: File,
  opts: { maxPages: number; onProgress?: (done: number) => void },
): Promise<DocumentText> {
  if (isPdf(file)) {
    const { pdfText, pdfPageImages } = await import('@/lib/pdf-text')
    const text = await pdfText(file, opts.maxPages)
    if (text.trim().length >= 20) return { text, fromPicture: false }
    // A scan: draw its first pages and read them as pictures.
    const pages = await pdfPageImages(file, Math.min(opts.maxPages, 4))
    const { imageText } = await import('@/lib/ocr-text')
    const parts: string[] = []
    for (const [i, page] of pages.entries()) {
      parts.push(
        await imageText(new File([page], 'page.png', { type: 'image/png' }), (p) =>
          opts.onProgress?.((i + p) / pages.length),
        ),
      )
    }
    return { text: parts.join('\n'), fromPicture: true }
  }
  const { imageText } = await import('@/lib/ocr-text')
  return { text: await imageText(file, opts.onProgress), fromPicture: true }
}
