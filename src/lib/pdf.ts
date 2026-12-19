import type { TDocumentDefinitions } from 'pdfmake/interfaces'
import { formatMoney } from '@/lib/money'
import { photoUrl } from '../../shared/schema/photo'
import type { PublicItinerary } from '../../shared/schema/shared-itinerary'
import { todayIst } from '../../shared/time'
import { deliverPdf, type DeliveryEnv, type DeliveryResult } from './pdf-delivery'
import { buildPdfDocument, pdfFileName } from './pdf-rules'

/**
 * Makes the itinerary PDF on the phone (spec 0025). The PDF library and the two fonts load only when
 * you tap Download PDF (AC-14), then stay in the service worker's cache for next time.
 */

const FONT_DIR = '/pdf-fonts/'
const FONTS = {
  Latin: { normal: 'noto-sans-latin-400-normal.woff', bold: 'noto-sans-latin-700-normal.woff' },
  Deva: {
    normal: 'noto-sans-devanagari-devanagari-400-normal.woff',
    bold: 'noto-sans-devanagari-devanagari-700-normal.woff',
  },
} as const

/** The cover photo must arrive within this long, or the PDF is made without it (AC-13). */
const COVER_WAIT_MS = 6000

/** Why a PDF could not be made, in words a person can act on. */
export class PdfError extends Error {}

function base64Of(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

type PdfMake = typeof import('pdfmake/build/pdfmake')

let ready: Promise<PdfMake> | null = null

/** Loads the library and registers the fonts once. A failure clears the cache so the next tap tries again. */
function loadPdfMake(): Promise<PdfMake> {
  ready ??= (async () => {
    const lib = await import('pdfmake/build/pdfmake')
    const pdfMake = ('default' in lib ? lib.default : lib) as PdfMake
    const vfs: Record<string, string> = {}
    for (const file of [...Object.values(FONTS.Latin), ...Object.values(FONTS.Deva)]) {
      const res = await fetch(FONT_DIR + file)
      if (!res.ok) throw new Error(`font ${file} ${res.status}`)
      vfs[file] = base64Of(await res.arrayBuffer())
    }
    pdfMake.addVirtualFileSystem(vfs)
    pdfMake.addFonts(FONTS)
    return pdfMake
  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

/** The cover photo as a JPEG data URL, or null when it cannot be had in time. Never throws (AC-13). */
async function loadCover(baseUrl: string): Promise<string | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), COVER_WAIT_MS)
  try {
    const res = await fetch(photoUrl(baseUrl, 1200, 1.91), { signal: controller.signal, mode: 'cors' })
    if (!res.ok) return null
    // Draw it through a canvas so a WebP or PNG always becomes the JPEG the PDF can hold.
    const bitmap = await createImageBitmap(await res.blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

/** Builds the PDF for the preview on screen. Throws a PdfError with a plain message. */
export async function makeItineraryPdf(preview: PublicItinerary): Promise<{ blob: Blob; fileName: string }> {
  let pdfMake: PdfMake
  try {
    pdfMake = await loadPdfMake()
  } catch {
    throw new PdfError(
      navigator.onLine
        ? "Couldn't load what the PDF needs. Try again."
        : 'Making a PDF needs a signal the first time. Connect once and try again.',
    )
  }
  const coverDataUrl = preview.trip.coverPhoto ? await loadCover(preview.trip.coverPhoto.baseUrl) : null
  try {
    const definition = buildPdfDocument(preview, {
      madeOn: todayIst(),
      formatMoney,
      ...(coverDataUrl ? { coverDataUrl } : {}),
    })
    const blob = await pdfMake.createPdf(definition as unknown as TDocumentDefinitions).getBlob()
    return { blob, fileName: pdfFileName(preview.trip.name) }
  } catch {
    throw new PdfError("Couldn't make the PDF. Try again.")
  }
}

/** Saves the file to the device's downloads. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** The real browser, with its share methods bound so they can be called loose. */
function browserEnv(): DeliveryEnv {
  return {
    ...(typeof navigator.canShare === 'function' ? { canShare: (d: { files: File[] }) => navigator.canShare(d) } : {}),
    ...(typeof navigator.share === 'function'
      ? { share: (d: { files: File[]; title?: string }) => navigator.share(d) }
      : {}),
    save: saveBlob,
  }
}

/** Opens the share sheet with the PDF, or downloads it where the browser cannot share files (AC-12). */
export function sendPdf(blob: Blob, fileName: string): Promise<DeliveryResult> {
  return deliverPdf(blob, fileName, browserEnv())
}
