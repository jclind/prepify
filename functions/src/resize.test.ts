import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { resizeBuffer, resizedMetadata, resizedPath, skipReason } from './resize'

const img = (name: string, extra: object = {}) => ({
  name,
  bucket: 'b',
  contentType: 'image/jpeg',
  ...extra,
})

test('resizedPath follows the extension naming rule', () => {
  // Prepify uploads are extensionless uuids: no format suffix is added.
  assert.equal(resizedPath('recipeImages/u1/abc-123', '400x400'), 'recipeImages/u1/abc-123_400x400')
  // Legacy names with an image extension get it swapped for .webp.
  assert.equal(resizedPath('recipeImages/photo.JPG', '800x800'), 'recipeImages/photo_800x800.webp')
  // An unknown extension is kept in the name.
  assert.equal(resizedPath('recipeImages/u1/a.b.heic', '400x400'), 'recipeImages/u1/a.b.heic_400x400')
})

test('skipReason matches the extension filters', () => {
  assert.equal(skipReason(img('recipeImages/u1/x')), null)
  assert.equal(skipReason(img('recipeImages/x.jpg')), null)
  assert.match(skipReason(img('profilePhotos/u1'))!, /outside/)
  assert.match(skipReason(img('recipeImagesX/u1/x'))!, /outside/)
  assert.match(skipReason(img('recipeImages/u1/x', { contentType: 'text/plain' }))!, /not an image/)
  assert.match(skipReason(img('recipeImages/u1/x', { contentType: 'image/heic' }))!, /unsupported/)
  assert.match(skipReason(img('recipeImages/u1/x', { contentEncoding: 'gzip' }))!, /gzip/)
  assert.match(skipReason(img('recipeImages/u1/x_400x400', { metadata: { resizedImage: 'true' } }))!, /already/)
})

test('resizedMetadata sets webp, cache header, and the resized flag', () => {
  const m = resizedMetadata('x_400x400', img('recipeImages/u1/x', { metadata: { firebaseStorageDownloadTokens: 't' } }))
  assert.equal(m.contentType, 'image/webp')
  assert.equal(m.cacheControl, 'public, max-age=604800, immutable')
  assert.equal(m.metadata.resizedImage, 'true')
  // A copied download token is replaced, as with the extension's REGENERATE_TOKEN default.
  assert.match(m.metadata.firebaseStorageDownloadTokens, /^[0-9a-f-]{36}$/)
  assert.equal(resizedMetadata('y', img('recipeImages/u1/y')).metadata.firebaseStorageDownloadTokens, undefined)
})

test('resizeBuffer fits inside the box and never enlarges', async () => {
  const big = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#c33' } }).jpeg().toBuffer()
  const out = await sharp(await resizeBuffer(big, '400x400')).metadata()
  assert.deepEqual([out.format, out.width, out.height], ['webp', 400, 200])
  const small = await sharp({ create: { width: 300, height: 600, channels: 3, background: '#3c3' } }).png().toBuffer()
  const out2 = await sharp(await resizeBuffer(small, '1600x1600')).metadata()
  assert.deepEqual([out2.format, out2.width, out2.height], ['webp', 300, 600])
})
