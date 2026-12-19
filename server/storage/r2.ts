import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NotFound,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { z } from 'zod'
import { ApiError } from '../errors.js'
import { inlineDisposition } from './disposition.js'
import { LINK_SECONDS, type FileStorage } from './types.js'

/**
 * Cloudflare R2 through the S3 API (spec 0007). The four R2_ variables are
 * read the first time a file route runs, not at startup, so everything else
 * keeps working on a machine without R2 (lazy configuration).
 */
const r2Env = z.object({
  R2_ACCOUNT_ID: z.string().trim().min(1),
  R2_ACCESS_KEY_ID: z.string().trim().min(1),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1),
  R2_BUCKET: z.string().trim().min(1),
})

export const notSetUp = () => new ApiError('internal_error', "File storage isn't set up yet")

export function createR2Storage(source: Record<string, string | undefined> = process.env): FileStorage {
  const parsed = r2Env.safeParse(source)
  if (!parsed.success) {
    // Names only, never values.
    const missing = parsed.error.issues.map((i) => i.path.join('.')).join(', ')
    console.error(JSON.stringify({ level: 'error', msg: 'r2 not configured', missing }))
    throw notSetUp()
  }
  const cfg = parsed.data
  const bucket = cfg.R2_BUCKET
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.R2_ACCESS_KEY_ID, secretAccessKey: cfg.R2_SECRET_ACCESS_KEY },
    // Without these the SDK signs a checksum into every presigned PUT, which a browser upload cannot send.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })

  async function deleteKeys(keys: readonly string[]) {
    // DeleteObjects takes up to 1,000 keys per call.
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000)
      await client.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } }),
      )
    }
  }

  return {
    createUploadUrl(key, contentType, size) {
      const cmd = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size })
      // content-type is signed, so the link can only store that type under that key.
      return getSignedUrl(client, cmd, { expiresIn: LINK_SECONDS, signableHeaders: new Set(['content-type']) })
    },
    createDownloadUrl(key, fileName, contentType) {
      const cmd = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: inlineDisposition(fileName),
        ResponseContentType: contentType,
      })
      return getSignedUrl(client, cmd, { expiresIn: LINK_SECONDS })
    },
    async headObject(key) {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
        return { size: res.ContentLength ?? 0, contentType: res.ContentType ?? null }
      } catch (e) {
        if (e instanceof NotFound || (e instanceof S3ServiceException && e.$metadata.httpStatusCode === 404))
          return null
        throw e
      }
    },
    deleteObjects: deleteKeys,
    async deletePrefix(prefix) {
      let token: string | undefined
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        )
        const keys = (page.Contents ?? []).map((o) => o.Key).filter((k): k is string => !!k)
        if (keys.length) await deleteKeys(keys)
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
    },
  }
}
