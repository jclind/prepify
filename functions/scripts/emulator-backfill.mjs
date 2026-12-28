// Backfill check: with only the Storage emulator running (no trigger), seed
// one extensionless and one legacy .jpg original, run the backfill, and check
// the variants. Run through `npm run test:emulator:backfill`.
import { execFile } from 'child_process'
import { promisify } from 'util'
import { initializeApp } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import sharp from 'sharp'

if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
  console.error('Run this through emulators:exec.')
  process.exit(1)
}
const STORAGE_BUCKET = 'demo-prepify.appspot.com'
initializeApp({ projectId: 'demo-prepify', storageBucket: STORAGE_BUCKET })
const bucket = getStorage().bucket()
const photo = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#49d' } }).jpeg().toBuffer()
await bucket.file('recipeImages/u2/old-upload').save(photo, { contentType: 'image/jpeg', resumable: false })
await bucket.file('recipeImages/legacy.jpg').save(photo, { contentType: 'image/jpeg', resumable: false })

// Not execFileSync: blocking here for the backfill's waits outlasts the
// emulator's keep-alive, and the next request then goes out on a dead socket.
const run = async args => (await promisify(execFile)('node', ['scripts/backfill.mjs', ...args], {
  env: { ...process.env, STORAGE_BUCKET, GCLOUD_PROJECT: 'demo-prepify' },
})).stdout
console.log(await run([]))
console.log(await run(['--write']))
const again = await run([])
console.log(again)

const [files] = await bucket.getFiles()
const names = files.map(f => f.name).sort()
console.log(names)
const want = [
  'recipeImages/legacy.jpg', 'recipeImages/legacy_1600x1600.webp', 'recipeImages/legacy_400x400.webp',
  'recipeImages/legacy_800x800.webp', 'recipeImages/u2/old-upload', 'recipeImages/u2/old-upload_1600x1600',
  'recipeImages/u2/old-upload_400x400', 'recipeImages/u2/old-upload_800x800',
]
const size = await sharp((await bucket.file('recipeImages/u2/old-upload_1600x1600').download())[0]).metadata()
const ok = JSON.stringify(names) === JSON.stringify(want) && again.includes('0 images without variants') &&
  size.width === 1200 && size.format === 'webp'
console.log(ok ? 'BACKFILL OK (1600 box kept the 1200 px original size, no enlarging)' : 'BACKFILL FAIL')
process.exit(ok ? 0 : 1)
