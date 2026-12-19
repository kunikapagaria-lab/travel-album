/**
 * Getting the finished PDF to the owner (spec 0025, AC-12): the phone's share sheet with the file when
 * the browser can share files, else a download. Kept apart from the PDF maker so it can be tested.
 */

export type DeliveryResult = 'shared' | 'saved' | 'cancelled'

/** The parts of the browser this needs, so a test can stand in for them. */
export interface DeliveryEnv {
  canShare?: (data: { files: File[] }) => boolean
  share?: (data: { files: File[]; title?: string }) => Promise<void>
  save: (blob: Blob, fileName: string) => void
}

/**
 * Opens the share sheet with the PDF when it can, else downloads it. Closing the sheet is not an error.
 * If the sheet refuses (the tap was too long ago, say), the file is downloaded instead, never lost.
 */
export async function deliverPdf(blob: Blob, fileName: string, env: DeliveryEnv): Promise<DeliveryResult> {
  const file = new File([blob], fileName, { type: 'application/pdf' })
  let canShareFile = false
  try {
    canShareFile = !!env.canShare?.({ files: [file] }) && typeof env.share === 'function'
  } catch {
    canShareFile = false
  }
  if (canShareFile) {
    try {
      await env.share!({ files: [file], title: fileName })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  env.save(blob, fileName)
  return 'saved'
}
