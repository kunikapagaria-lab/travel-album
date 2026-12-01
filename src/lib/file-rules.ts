import { LIMITS } from '../../shared/limits.js'
import { ATTACHMENT_TYPES } from '../../shared/schema/attachment.js'

/**
 * Pure checks for ticket files (spec 0007, AC-7). A wrong type or a too large
 * file is refused on the device, before any upload, with a message naming it.
 */

export type AttachmentType = (typeof ATTACHMENT_TYPES)[number]

/** For the file input. Image types (not just extensions) let a phone offer its camera too. */
export const FILE_ACCEPT = [...ATTACHMENT_TYPES, '.heic', '.pdf', '.jpg', '.jpeg', '.png', '.webp'].join(',')

const BY_EXTENSION: Record<string, AttachmentType> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
}

/**
 * The type the server will be told. Some browsers leave `type` empty for HEIC
 * (and now and then for others), so the extension decides only then.
 */
export function attachmentTypeOf(file: { name: string; type: string }): AttachmentType | null {
  const declared = file.type.toLowerCase()
  if ((ATTACHMENT_TYPES as readonly string[]).includes(declared)) return declared as AttachmentType
  if (declared === 'image/jpg') return 'image/jpeg'
  if (declared && declared !== 'application/octet-stream') return null
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXTENSION[ext] ?? null
}

export type FileCheck = { ok: true; contentType: AttachmentType } | { ok: false; error: string }

export function checkPickedFile(file: { name: string; type: string; size: number }): FileCheck {
  const contentType = attachmentTypeOf(file)
  if (!contentType) return { ok: false, error: `${file.name} isn't a PDF, JPEG, PNG, WebP or HEIC file` }
  if (file.size === 0) return { ok: false, error: `${file.name} is empty` }
  if (file.size > LIMITS.attachmentBytes) {
    return { ok: false, error: `${file.name} is over ${LIMITS.attachmentBytes / 1024 / 1024} MB` }
  }
  return { ok: true, contentType }
}

/** "820 KB", "2.4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  const mb = bytes / 1024 / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}
