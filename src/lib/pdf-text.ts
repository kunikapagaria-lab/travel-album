import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

/** Pages read from a ticket; the details are always near the front. */
const MAX_PAGES = 5

/**
 * The text of a PDF, line by line, read on this device with PDF.js (spec 0019).
 * Empty for a scanned PDF, which holds only pictures. Loaded only when used.
 */
export async function pdfText(file: File, maxPages = MAX_PAGES): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    const doc = await task.promise
    const lines: string[] = []
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      // Words on the same height make one line, read left to right.
      const rows = new Map<number, { x: number; text: string }[]>()
      const words = content.items.filter((item): item is TextItem => 'str' in item && item.str.trim() !== '')
      // Slanted text is a watermark ("Trip# 123 ..." across the page). Dropped, unless the whole page is slanted.
      const slanted = (item: TextItem) => Math.abs(item.transform[1]) > 0.01 && Math.abs(item.transform[2]) > 0.01
      const marks = words.filter(slanted).length
      for (const item of words) {
        if (marks * 2 < words.length && slanted(item)) continue
        const y = Math.round(item.transform[5] / 3)
        const row = rows.get(y) ?? []
        row.push({ x: item.transform[4], text: item.str })
        rows.set(y, row)
      }
      for (const [, row] of [...rows].sort((a, b) => b[0] - a[0])) {
        lines.push(
          row
            .sort((a, b) => a.x - b.x)
            .map((w) => w.text)
            .join(' '),
        )
      }
    }
    return lines.join('\n')
  } finally {
    await task.destroy()
  }
}

/** The pages of a PDF as pictures, for the text reader when the PDF is a scan with no text of its own. */
export async function pdfPageImages(file: File, maxPages: number): Promise<Blob[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    const doc = await task.promise
    const out: Blob[] = []
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(3, 2200 / Math.max(base.width, base.height)) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      out.push(
        await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No image'))), 'image/png'),
        ),
      )
    }
    return out
  } finally {
    await task.destroy()
  }
}
