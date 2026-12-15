import type { getStorage } from 'firebase-admin/storage'
import { logger } from 'firebase-functions'
import * as path from 'path'
import {
  config,
  resizeBuffer,
  resizedMetadata,
  resizedPath,
  skipReason,
  StorageObjectLike,
} from './resize'

type Bucket = ReturnType<ReturnType<typeof getStorage>['bucket']>

/**
 * Resize one uploaded object into every configured size. Used by the trigger
 * in index.ts and by scripts/backfill.mjs. Returns false if any size failed.
 */
export async function handleUpload(
  bucket: Bucket,
  object: StorageObjectLike
): Promise<boolean> {
  const reason = skipReason(object)
  if (reason) {
    logger.debug(`Skipping ${object.name}: ${reason}`)
    return true
  }

  const [original] = await bucket.file(object.name).download()

  const results = await Promise.allSettled(
    config.imageSizes.map(async size => {
      const destination = resizedPath(object.name, size)
      const buffer = await resizeBuffer(original, size)
      await bucket.file(destination).save(buffer, {
        resumable: false,
        metadata: resizedMetadata(path.posix.basename(destination), object),
      })
      return destination
    })
  )

  const failed = results.filter(r => r.status === 'rejected')
  for (const r of failed) {
    logger.error(`Resize failed for ${object.name}`, (r as PromiseRejectedResult).reason)
  }
  if (failed.length === 0) {
    logger.info(`Resized ${object.name}`, {
      outputs: results.map(r => (r as PromiseFulfilledResult<string>).value),
    })
  }
  return failed.length === 0
}
