const { randomUUID } = require('node:crypto')
const { getStorage } = require('firebase-admin/storage')

// Firebase Storage download URLs look like:
//   https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<url-encoded-path>?alt=media&token=...
// Pull out the bucket and the decoded object path so the file can be deleted
// server-side. Returns null for anything that isn't a recognizable URL (e.g.
// empty string, an already-relative path, or a non-Firebase URL).
function parseStorageUrl(url) {
  if (typeof url !== 'string') return null
  const match = url.match(/\/b\/([^/]+)\/o\/([^?]+)/)
  if (!match) return null
  return { bucket: match[1], path: decodeURIComponent(match[2]) }
}

// Buckets that belong to this Firebase project: FIREBASE_STORAGE_BUCKET, plus
// both default bucket names for the service account's project (older projects
// use `<id>.appspot.com`, newer ones `<id>.firebasestorage.app`). Prod's images
// live in `prepify-9b974.appspot.com`. Read at call time so tests can set env.
function allowedBuckets() {
  const buckets = new Set()
  if (process.env.FIREBASE_STORAGE_BUCKET) buckets.add(process.env.FIREBASE_STORAGE_BUCKET)
  let projectId = null
  try {
    projectId = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}').project_id
  } catch {
    // An unparseable service account fails auth init loudly elsewhere.
  }
  if (typeof projectId === 'string' && projectId) {
    buckets.add(`${projectId}.appspot.com`)
    buckets.add(`${projectId}.firebasestorage.app`)
  }
  return buckets
}

function isAllowedBucket(bucket) {
  return allowedBuckets().has(bucket)
}

// Strict parse for a URL a client hands us to store: exactly
// `https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<one encoded segment>`.
// parseStorageUrl above matches `/b/.../o/...` anywhere in any string, which is
// fine for deleting our own stored URLs but not for accepting new ones.
function parseUploadUrl(url) {
  if (typeof url !== 'string') return null
  let u
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.host !== 'firebasestorage.googleapis.com') return null
  const match = u.pathname.match(/^\/v0\/b\/([^/]+)\/o\/([^/]+)$/)
  if (!match) return null
  try {
    return { bucket: match[1], path: decodeURIComponent(match[2]) }
  } catch {
    return null
  }
}

// True when `path` is an image the given uid uploaded: exactly
// `recipeImages/{ownerUid}/{file}`, the shape the client writes and
// storage.rules lets only that uid create.
function isOwnRecipeImagePath(path, ownerUid) {
  if (typeof ownerUid !== 'string' || !ownerUid || ownerUid.includes('/')) return false
  const prefix = `recipeImages/${ownerUid}/`
  if (!path.startsWith(prefix)) return false
  const file = path.slice(prefix.length)
  return file !== '' && !file.includes('/') && file !== '.' && file !== '..'
}

// True when `path` is the uid's avatar, `profilePhotos/{uid}`, the one path
// AuthContext uploads to and storage.rules lets only that uid write.
function isOwnProfilePhotoPath(path, uid) {
  return typeof uid === 'string' && uid !== '' && !uid.includes('/') && path === `profilePhotos/${uid}`
}

// Shared check for an image URL a client asks us to store. Returns an error
// string for a 400, or null when `url` is a download URL in this project's
// bucket whose path passes `isOwnPath`.
function ownUploadUrlError(url, isOwnPath, label) {
  if (typeof url !== 'string') return `${label} must be a string`
  const parsed = parseUploadUrl(url)
  if (!parsed) return `${label} must be a Firebase Storage download URL`
  if (!isAllowedBucket(parsed.bucket)) return `${label} is not in this site's storage bucket`
  if (!isOwnPath(parsed.path)) return `${label} must be an image you uploaded`
  return null
}

// A recipe image must be the caller's own upload under recipeImages/{uid}/.
// Without this a recipe could point at another user's photo or avatar (which
// then gets moderated, displayed and, before #359, deleted as if it were the
// author's), at an outside host, or at a non-string that skipped the scan.
function recipeImageUrlError(url, uid) {
  return ownUploadUrlError(url, path => isOwnRecipeImagePath(path, uid), 'recipeImage')
}

function profilePhotoUrlError(url, uid) {
  return ownUploadUrlError(url, path => isOwnProfilePhotoPath(path, uid), 'photoURL')
}

// Best-effort deletion of a recipe's image from Firebase Storage. Never throws:
// an orphaned image is undesirable but must not fail (or roll back) the recipe
// deletion it accompanies. Returns true only when a file was actually deleted.
//
// `recipeImage` is client-supplied and the Admin SDK ignores storage.rules, so
// the URL alone can't be trusted: a user could point their recipe at someone
// else's photo or avatar, delete the recipe, and take the other file with it.
// Only a file under the recipe owner's own `recipeImages/{uid}/` prefix, in
// this project's bucket, is deleted. Anything else (another user's image, an avatar, a legacy flat
// `recipeImages/{filename}` path) is left in place: an orphan beats a wrong delete.
async function deleteRecipeImage(url, ownerUid) {
  const parsed = parseStorageUrl(url)
  if (!parsed) return false
  if (!isAllowedBucket(parsed.bucket) || !isOwnRecipeImagePath(parsed.path, ownerUid)) {
    console.warn('Skipped deleting a recipe image outside the owner\'s prefix:', parsed.bucket, parsed.path)
    return false
  }
  try {
    await getStorage().bucket(parsed.bucket).file(parsed.path).delete()
    return true
  } catch (err) {
    console.error('Failed to delete recipe image from storage:', err.message)
    return false
  }
}

// True only when Storage says the file behind an accepted recipe image URL isn't
// there. An error counts as present, so a Storage outage can't drop a photo the
// caller really did upload.
async function isRecipeImageMissing(url) {
  const parsed = parseUploadUrl(url)
  if (!parsed) return false
  try {
    const [exists] = await getStorage().bucket(parsed.bucket).file(parsed.path).exists()
    return !exists
  } catch (err) {
    console.error('Failed to check a recipe image in storage:', err.message)
    return false
  }
}

// Best-effort deletion of a user's profile photo, which (unlike recipe images)
// we only know by its Storage PATH — `profilePhotos/{uid}`, written by the
// client's AuthContext.updateProfileData — not by a download URL. Never throws,
// same posture as deleteRecipeImage: an orphaned avatar must not fail (or roll
// back) the account deletion it accompanies. Returns true only when a file was
// actually deleted.
//
// The Admin SDK isn't initialized with a default storageBucket, so we can only
// name the bucket explicitly from FIREBASE_STORAGE_BUCKET. When it's unset we
// SKIP the cleanup (return false) rather than calling the argless
// getStorage().bucket(), which throws "Bucket name not specified" — that throw
// was previously swallowed, logging a spurious error on every account deletion
// and orphaning the avatar. Skipping matches the `.env.example` contract
// ("leave empty to skip profile-photo cleanup — an orphaned avatar is tolerated").
async function deleteProfilePhoto(uid) {
  if (!uid || typeof uid !== 'string') return false
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET
  if (!bucketName) return false
  const path = `profilePhotos/${uid}`
  try {
    await getStorage().bucket(bucketName).file(path).delete()
    return true
  } catch (err) {
    console.error('Failed to delete profile photo from storage:', err.message)
    return false
  }
}

// Approved avatars: `approvedPhotos/{uid}/{uuid}`, a copy per approved photo.
// storage.rules grants clients nothing under this prefix, so a user can't change
// a photo after it was screened. That also makes it unreadable without the
// download token in its URL.
const approvedPhotoPrefix = uid => `approvedPhotos/${uid}/`

// Have `write(file, bucket)` fill a fresh approved-photo path and return its
// download URL. Throws, leaving nothing behind, when that fails.
async function storeApprovedPhoto(bucketName, uid, write) {
  const bucket = getStorage().bucket(bucketName)
  const copy = bucket.file(approvedPhotoPrefix(uid) + randomUUID())
  await write(copy, bucket)
  // A copy keeps the upload's token, which the owner has had; give it its own.
  const token = randomUUID()
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(copy.name)}?alt=media&token=${token}`
  try {
    await copy.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } })
  } catch (err) {
    await deleteApprovedPhoto(url, uid)
    throw err
  }
  return url
}

// Copy a user's uploaded avatar to a fresh approved-photo path in the same
// bucket and return the copy's download URL. `uploadUrl` must already have
// passed profilePhotoUrlError. Throws when the copy fails.
async function copyProfilePhoto(uploadUrl, uid) {
  const { bucket: bucketName, path } = parseUploadUrl(uploadUrl)
  return storeApprovedPhoto(bucketName, uid, (copy, bucket) => bucket.file(path).copy(copy))
}

// Where Google serves account photos from, and the only outside host a photo is
// ever fetched from: the URL comes off the Auth record, so a client chose it.
const GOOGLE_PHOTO_ORIGIN = 'https://lh3.googleusercontent.com'
// The same cap storage.rules puts on an uploaded photo.
const PHOTO_MAX_BYTES = 5 * 1024 * 1024
const PHOTO_FETCH_TIMEOUT_MS = 8000
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

function isGooglePhotoUrl(url) {
  try {
    return new URL(url).origin === GOOGLE_PHOTO_ORIGIN
  } catch {
    return false
  }
}

// Same as copyProfilePhoto for a Google account photo, which must already have
// passed isGooglePhotoUrl. Throws on anything but an image under the size cap.
async function copyGooglePhoto(photoUrl, uid) {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET
  if (!bucketName) throw new Error('FIREBASE_STORAGE_BUCKET is not set')
  const res = await fetch(new URL(photoUrl), {
    redirect: 'error',
    signal: AbortSignal.timeout(PHOTO_FETCH_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Google photo HTTP ${res.status}`)
  const contentType = res.headers.get('content-type')?.split(';')[0].trim()
  if (!PHOTO_TYPES.includes(contentType)) throw new Error('Google photo is not an image')
  const chunks = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > PHOTO_MAX_BYTES) throw new Error('Google photo is too large')
    chunks.push(chunk)
  }
  const data = Buffer.concat(chunks)
  return storeApprovedPhoto(bucketName, uid, copy => copy.save(data, { contentType, resumable: false }))
}

// Best-effort deletion of one approved copy. Never throws, and ignores a URL
// that isn't one of this user's copies.
async function deleteApprovedPhoto(url, uid) {
  const parsed = parseUploadUrl(url)
  if (!parsed || !isAllowedBucket(parsed.bucket) || !parsed.path.startsWith(approvedPhotoPrefix(uid))) return
  try {
    await getStorage().bucket(parsed.bucket).file(parsed.path).delete()
  } catch (err) {
    console.error('Failed to delete approved photo from storage:', err.message)
  }
}

// Best-effort deletion of every approved copy a user has, for account deletion.
// `currentUrl` (their published photo) names its own bucket; the prefix sweep
// covers FIREBASE_STORAGE_BUCKET and any copy an earlier failure left behind.
async function deleteApprovedPhotos(uid, currentUrl) {
  if (!uid || typeof uid !== 'string') return
  const buckets = new Set([parseUploadUrl(currentUrl)?.bucket, process.env.FIREBASE_STORAGE_BUCKET])
  for (const bucket of buckets) {
    if (!bucket || !isAllowedBucket(bucket)) continue
    try {
      await getStorage().bucket(bucket).deleteFiles({ prefix: approvedPhotoPrefix(uid) })
    } catch (err) {
      console.error('Failed to delete approved photos from storage:', err.message)
    }
  }
}

module.exports = {
  parseStorageUrl,
  isOwnRecipeImagePath,
  isAllowedBucket,
  recipeImageUrlError,
  profilePhotoUrlError,
  deleteRecipeImage,
  isRecipeImageMissing,
  deleteProfilePhoto,
  copyProfilePhoto,
  isGooglePhotoUrl,
  copyGooglePhoto,
  deleteApprovedPhoto,
  deleteApprovedPhotos,
}
