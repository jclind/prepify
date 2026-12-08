// Resizes recipe images that have no variants yet. The Resize Images
// extension's own backfill task is gone, so this replaces it.
//
// Dry run by default: lists what it would resize. Add --write to resize.
//
//   Emulator:  run through emulators:exec (FIREBASE_STORAGE_EMULATOR_HOST set).
//   Real project (owner only): gcloud auth application-default login, then
//     GCLOUD_PROJECT=<project-id> STORAGE_BUCKET=<bucket> node scripts/backfill.mjs [--write]
//
// It needs `npm run build` first, since it loads the compiled resizer.
import { initializeApp } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { handleUpload } = require('../lib/handler.js')
const { config, resizedPath, skipReason } = require('../lib/resize.js')

const write = process.argv.includes('--write')
const bucketName = process.env.STORAGE_BUCKET
if (!bucketName) {
  console.error('Set STORAGE_BUCKET to the bucket name.')
  process.exit(1)
}
initializeApp({ storageBucket: bucketName })
const bucket = getStorage().bucket()

const [files] = await bucket.getFiles({ prefix: 'recipeImages/' })
const names = new Set(files.map(f => f.name))
let todo = 0
let ok = 0
let failed = 0
for (const file of files) {
  const object = { ...file.metadata, name: file.name, bucket: bucket.name }
  if (skipReason(object)) continue
  const missing = config.imageSizes.filter(size => !names.has(resizedPath(file.name, size)))
  if (missing.length === 0) continue
  todo++
  console.log(`${write ? 'Resizing' : 'Would resize'} ${file.name} (missing ${missing.join(', ')})`)
  if (write) (await handleUpload(bucket, object)) ? ok++ : failed++
}
console.log(write
  ? `Done: ${ok} resized, ${failed} failed, of ${todo} without variants.`
  : `${todo} images without variants. Run again with --write to resize them.`)
process.exit(failed ? 1 : 0)
