/*
 * Ported from the Firebase "Resize Images" extension
 * (github.com/firebase/extensions, storage-resize-images), which is
 * Copyright 2019 Google LLC and licensed under the Apache License 2.0
 * (https://www.apache.org/licenses/LICENSE-2.0).
 *
 * Changes from the original: only the code paths that Prepify's extension
 * config uses are kept. No AI content filter, no placeholder image, no
 * Eventarc events, no failed-images path, no backfill task. The naming,
 * resize, conversion, and metadata rules are unchanged.
 */

import { randomUUID } from 'crypto'
import * as path from 'path'
import sharp from 'sharp'

// Prepify's settings, copied from its old config for the extension.
// IMG_SIZES must stay in step with RECIPE_IMAGE_VARIANT_WIDTHS in
// src/util/recipeImageVariants.ts and RECIPE_IMAGE_COPY_SIZES in
// server/util/firebaseStorage.js, which delete the copies with the original.
export const config = {
  includePathList: ['/recipeImages'],
  imageSizes: ['400x400', '800x800', '1600x1600'],
  imageType: 'webp',
  cacheControlHeader: 'public, max-age=604800, immutable',
  // Prepify never set IS_ANIMATED, and the extension defaults it to true.
  animated: true,
}

// Same lists as the extension's global.ts.
export const supportedContentTypes = [
  'image/jpg',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/webp',
  'image/gif',
  'image/avif',
]

const supportedImageContentTypeMap: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  tif: 'image/tif',
  tiff: 'image/tiff',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  jfif: 'image/jpeg',
}

const supportedExtensions = Object.keys(supportedImageContentTypeMap).map(
  type => `.${type}`
)

// The fields of a Storage object that the resizer reads. Both the 1st gen
// ObjectMetadata and the 2nd gen StorageObjectData have them.
export interface StorageObjectLike {
  name: string
  bucket: string
  generation?: string | number
  contentType?: string
  contentEncoding?: string
  contentDisposition?: string
  contentLanguage?: string
  cacheControl?: string
  metadata?: Record<string, string>
}

// The extension's startsWithArray(): a configured path matches the directory
// itself or anything below it.
function startsWithArray(userInputPaths: string[], imagePath: string) {
  return userInputPaths.some(userPath => {
    const trimmed = userPath
      .trim()
      .replace(/\*/g, '([a-zA-Z0-9_\\-\\+.\\s\\/]*)?')
    return new RegExp('^' + trimmed + '(?:/.*|$)').test(imagePath)
  })
}

/** Returns the reason an object is skipped, or null if it should be resized. */
export function skipReason(object: StorageObjectLike): string | null {
  const { contentType } = object
  const dir = path.posix.resolve('/', path.posix.dirname(object.name))

  if (!contentType) return 'no content type'
  if (!contentType.startsWith('image/')) return `not an image (${contentType})`
  if (object.contentEncoding === 'gzip') return 'gzip encoded'
  if (!supportedContentTypes.includes(contentType)) {
    return `unsupported type ${contentType}`
  }
  if (!startsWithArray(config.includePathList, dir)) {
    return `outside ${config.includePathList.join(', ')}`
  }
  if (object.metadata?.resizedImage === 'true') return 'already a resized image'
  if (object.metadata?.resizeFailed) return 'an earlier resize failed'
  return null
}

/**
 * The output path for one size, by the extension's rule. A file with a known
 * image extension gets the extension swapped for the output format
 * (photo.jpg -> photo_400x400.webp). Anything else, including Prepify's
 * extensionless uuid uploads, keeps its full name and gets only the size
 * suffix (uuid -> uuid_400x400). See firebase/extensions issue 476.
 */
export function resizedPath(objectName: string, size: string): string {
  const { ext, dir, name } = path.posix.parse(objectName)
  const fileName = supportedExtensions.includes(ext.toLowerCase())
    ? `${name}_${size}${ext ? `.${config.imageType}` : ext}`
    : `${name}${ext}_${size}`
  return path.posix.normalize(path.posix.join(dir, fileName))
}

/** Upload metadata for a resized copy, by the extension's constructMetadata(). */
export function resizedMetadata(
  fileName: string,
  original: StorageObjectLike
) {
  const contentDisposition = original.contentDisposition
    ? original.contentDisposition.replace(
        /(filename\*=utf-8''[^;\s]+)/,
        `filename*=utf-8''${fileName}`
      )
    : ''
  return {
    contentDisposition,
    contentEncoding: original.contentEncoding,
    contentLanguage: original.contentLanguage,
    contentType: supportedImageContentTypeMap[config.imageType],
    cacheControl: config.cacheControlHeader || original.cacheControl,
    metadata: resizedCustomMetadata(original.metadata),
  }
}

// Copies the original's custom metadata and flags the copy as resized.
// Prepify never set REGENERATE_TOKEN, which defaults to true, so a copied
// download token is swapped for a new one: the variant never shares the
// original's token.
function resizedCustomMetadata(original: Record<string, string> = {}) {
  const metadata: Record<string, string> = { ...original, resizedImage: 'true' }
  if (metadata.firebaseStorageDownloadTokens) {
    metadata.firebaseStorageDownloadTokens = randomUUID()
  }
  return metadata
}

/**
 * Resize to fit inside the box (never enlarging), honor EXIF rotation, and
 * convert to the output format. Same sharp calls as the extension's resize()
 * and convertType(). The extension also round-trips through a temp file,
 * which this skips; dimensions and format come out the same.
 */
export async function resizeBuffer(
  input: Buffer,
  size: string
): Promise<Buffer> {
  const [width, height] = size.split(/[x,]/).map(n => parseInt(n, 10))
  // The extension passes failOnError: false. sharp 0.35 dropped that name;
  // failOn: 'none' is its replacement and keeps the lenient decoding.
  const resized = await sharp(input, {
    failOn: 'none',
    animated: config.animated,
  })
    .rotate()
    .resize(width, height, { fit: 'inside', withoutEnlargement: true })
    .toBuffer()
  return sharp(resized, { animated: config.animated }).webp({}).toBuffer()
}
