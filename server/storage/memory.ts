import { inlineDisposition } from './disposition.js'
import type { FileStorage } from './types.js'

/**
 * An in memory stand in for R2, for route checks and tests. `put` plays the
 * part of the browser's upload; the signed links are fake URLs carrying the key.
 */
export function createMemoryStorage() {
  const objects = new Map<string, { size: number; contentType: string }>()
  const storage: FileStorage & {
    objects: typeof objects
    put(key: string, size: number, contentType: string): void
  } = {
    objects,
    put(key, size, contentType) {
      objects.set(key, { size, contentType })
    },
    async createUploadUrl(key, contentType, size) {
      return `memory://upload/${key}?type=${encodeURIComponent(contentType)}&size=${size}`
    },
    async createDownloadUrl(key, fileName) {
      return `memory://download/${key}?disposition=${encodeURIComponent(inlineDisposition(fileName))}`
    },
    async headObject(key) {
      return objects.get(key) ?? null
    },
    async deleteObjects(keys) {
      for (const k of keys) objects.delete(k)
    },
    async deletePrefix(prefix) {
      for (const k of [...objects.keys()]) if (k.startsWith(prefix)) objects.delete(k)
    },
  }
  return storage
}
