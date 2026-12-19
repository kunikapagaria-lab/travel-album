import { useDeviceLive, waitingBytes } from '@/lib/album'
import { deviceDb } from '@/lib/device-store'
import { stuckUploads, waitingUploads } from '@/lib/photo-outbox'
import { isFull, spaceLeft, type Usage } from '@/lib/photo-sync-rules'

/**
 * What the album footer needs about cloud space and uploads (spec 0022): the
 * last known usage, how many photos wait to upload, and the room left. It
 * reads only the phone's own database, so it works offline (AC-15).
 */

export interface PhotoSpace {
  usage: Usage | null
  waiting: number
  /** Uploads failing again and again while online (spec 0022 review fix). */
  stuck: number
  left: number | null
  full: boolean
}

const NONE: PhotoSpace = { usage: null, waiting: 0, stuck: 0, left: null, full: false }

export function usePhotoSpace(userId: string | null): PhotoSpace {
  return useDeviceLive<PhotoSpace>(
    userId
      ? async () => {
          const usage = (await deviceDb().photoSync.get(userId))?.usage ?? null
          const [waiting, stuck, bytes] = await Promise.all([
            waitingUploads(userId),
            stuckUploads(userId),
            waitingBytes(userId),
          ])
          const left = spaceLeft(usage, bytes)
          return { usage, waiting, stuck, left, full: isFull(left) }
        }
      : null,
    [userId],
    NONE,
  ).data
}
