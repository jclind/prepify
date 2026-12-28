// Uploads a test image to the Storage emulator and waits for the three
// variants. Run through `npm run test:emulator`, which starts the Storage and
// Functions emulators under the demo-prepify project. Touches no real project.
import { initializeApp } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import sharp from 'sharp'

if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
  console.error('FIREBASE_STORAGE_EMULATOR_HOST is not set. Run this through emulators:exec.')
  process.exit(1)
}

initializeApp({ projectId: 'demo-prepify', storageBucket: 'demo-prepify.appspot.com' })
const bucket = getStorage().bucket()

const original = 'recipeImages/test-uid/0b6c2f1e-smoke-test'
const expected = {
  [`${original}_400x400`]: [400, 300],
  [`${original}_800x800`]: [800, 600],
  [`${original}_1600x1600`]: [1600, 1200],
}

const photo = await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#d94' } }).jpeg().toBuffer()
await bucket.file(original).save(photo, { contentType: 'image/jpeg', resumable: false })
// Outside /recipeImages: must not be resized.
await bucket.file('profilePhotos/test-uid').save(photo, { contentType: 'image/jpeg', resumable: false })
console.log(`Uploaded ${original} (2400x1800 jpeg)`)

const deadline = Date.now() + 60_000
let missing = Object.keys(expected)
while (missing.length && Date.now() < deadline) {
  await new Promise(r => setTimeout(r, 1000))
  const found = await Promise.all(missing.map(p => bucket.file(p).exists().then(([e]) => e)))
  missing = missing.filter((_, i) => !found[i])
}
if (missing.length) {
  console.error('Missing after 60 s:', missing)
  process.exit(1)
}

let ok = true
for (const [p, [w, h]] of Object.entries(expected)) {
  const [buf] = await bucket.file(p).download()
  const [meta] = await bucket.file(p).getMetadata()
  const info = await sharp(buf).metadata()
  const good = info.format === 'webp' && info.width === w && info.height === h &&
    meta.contentType === 'image/webp' && meta.metadata?.resizedImage === 'true' &&
    meta.cacheControl === 'public, max-age=604800, immutable'
  ok &&= good
  console.log(`${good ? 'OK  ' : 'FAIL'} ${p}  ${info.format} ${info.width}x${info.height}  ${meta.contentType}  cache="${meta.cacheControl}"  resizedImage=${meta.metadata?.resizedImage}`)
}

// Give any stray trigger time to run, then check nothing else was written.
await new Promise(r => setTimeout(r, 3000))
const [files] = await bucket.getFiles()
const names = files.map(f => f.name).sort()
console.log('Bucket contents:', names)
const extra = names.filter(n => n !== original && n !== 'profilePhotos/test-uid' && !(n in expected))
if (extra.length) {
  console.error('Unexpected objects (a variant was resized again, or a profile photo was resized):', extra)
  ok = false
}

// Delete only the upload as soon as its copies appear, which is what the app's
// cleanup amounts to when it runs too early. The function should remove them.
const doomed = 'recipeImages/test-uid/deleted-mid-resize'
const under = async () => (await bucket.getFiles({ prefix: doomed }))[0].map(f => f.name)
await bucket.file(doomed).save(photo, { contentType: 'image/jpeg', resumable: false })
const written = Date.now() + 60_000
while ((await under()).length < 4 && Date.now() < written) await new Promise(r => setTimeout(r, 100))
const before = await under()
await bucket.file(doomed).delete()
const removed = Date.now() + 20_000
while ((await under()).length && Date.now() < removed) await new Promise(r => setTimeout(r, 500))
const left = await under()
const cleaned = before.length === 4 && left.length === 0
ok &&= cleaned
console.log(`${cleaned ? 'OK  ' : 'FAIL'} upload deleted right after its copies were written: ${before.length - 1} copies before, ${left.length} files left`)
process.exit(ok ? 0 : 1)
