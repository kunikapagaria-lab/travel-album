/**
 * `Content-Disposition` for a download (spec 0007): inline, so the phone's own
 * viewer opens it, with the original file name. Quotes, backslashes and non
 * ASCII characters never reach the plain `filename`; the exact name goes in
 * `filename*` (RFC 6266 and RFC 5987).
 */
export function inlineDisposition(fileName: string): string {
  const fallback =
    fileName
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // accents off: é becomes e
      .replace(/[^\x20-\x7e]/g, '_') // anything else outside printable ASCII
      .replace(/["\\]/g, '_')
      .trim() || 'file'
  const exact = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `inline; filename="${fallback}"; filename*=UTF-8''${exact}`
}
