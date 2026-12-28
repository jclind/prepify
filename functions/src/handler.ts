import type { getStorage } from 'firebase-admin/storage'
import { logger } from 'firebase-functions'
import { setTimeout as sleep } from 'timers/promises'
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

// How long to wait between writing the copies and checking that the original is
// still there. The app's cleanup deletes an upload and its copies at the same
// moment, so a check right after the write could run while the upload's delete
// is still on its way, and leave a copy that the cleanup had just missed.
const SETTLE_MS = 5000

const statusOf = (err: unknown) => (err as { code?: unknown } | null)?.code

/**
 * Resize one uploaded object into every configured size. Used by the trigger
 * in index.ts and by scripts/backfill.mjs. Returns false if any size failed.
 *
 * If the upload is deleted or replaced while this runs, the copies it wrote
 * are deleted again, so a removed photo leaves nothing behind.
 */
export async function handleUpload(
  bucket: Bucket,
  object: StorageObjectLike,
  settleMs = SETTLE_MS
): Promise<boolean> {
  const reason = skipReason(object)
  if (reason) {
    logger.debug(`Skipping ${object.name}: ${reason}`)
    return true
  }

  // Pinned to this upload's generation, so a new file at the same path counts
  // as a replacement. That file has its own event.
  const source = bucket.file(object.name, { generation: object.generation })
  let original: Buffer
  try {
    ;[original] = await source.download()
  } catch (err) {
    if (statusOf(err) !== 404) throw err
    logger.info(`Skipping ${object.name}: deleted before it was resized`)
    return true
  }

  const results = await Promise.allSettled(
    config.imageSizes.map(async size => {
      const copy = bucket.file(resizedPath(object.name, size))
      const buffer = await resizeBuffer(original, size)
      await copy.save(buffer, {
        resumable: false,
        metadata: resizedMetadata(path.posix.basename(copy.name), object),
      })
      return copy
    })
  )
  const copies = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []))
  for (const r of results) {
    if (r.status === 'rejected') logger.error(`Resize failed for ${object.name}`, r.reason)
  }

  await sleep(settleMs)
  const [stillThere] = await source.exists()
  if (!stillThere) {
    await Promise.all(copies.map(deleteCopy))
    logger.info(`Removed the copies of ${object.name}: it was deleted while being resized`)
    return true
  }

  if (copies.length < results.length) return false
  logger.info(`Resized ${object.name}`, { outputs: copies.map(c => c.name) })
  return true
}

// Deletes the copy this run wrote, and only that one. 404 means the app's
// cleanup got to it first, and 412 that a newer upload's copy is there now.
async function deleteCopy(copy: ReturnType<Bucket['file']>) {
  try {
    await copy.delete({ ifGenerationMatch: copy.metadata.generation })
  } catch (err) {
    if (![404, 412].includes(statusOf(err) as number)) {
      logger.error(`Failed to remove ${copy.name}`, err)
    }
  }
}
