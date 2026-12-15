// The public name and photo of a user: `publicName` and `publicPhotoURL` on
// their userProfiles doc. Only values the server moderated are stored there,
// and public pages read nothing else. Firebase Auth also holds a displayName
// and photoURL, but a client can write those directly, so they are only good
// for showing a user their own account.

const { getAuth } = require('firebase-admin/auth')
const { moderateText } = require('./textModeration')
const { moderateImage } = require('./imageModeration')
const { checkPaidQuota, VISION_QUOTA } = require('./paidQuota')
const {
  copyProfilePhoto,
  copyGooglePhoto,
  isGooglePhotoUrl,
  deleteApprovedPhoto,
  profilePhotoUrlError,
} = require('./firebaseStorage')

const DISPLAY_NAME_MAX_LENGTH = 50

// Publish an approved value (null removes it) and return the one it replaced.
async function setPublicField(db, uid, field, value) {
  const before = await db.collection('userProfiles').findOneAndUpdate(
    { _id: uid },
    { $set: { [field]: value, updatedAt: new Date() } },
    { upsert: true, returnDocument: 'before' }
  )
  return before?.[field] ?? null
}

// Publish an approved value only if the user has never had one, so a check that
// takes a while can't overwrite a name or photo they set (or removed, which
// stores null) in the meantime, or bring back an account they deleted. Returns
// whether it was published.
async function setPublicFieldIfUnset(db, uid, field, value) {
  if (!(await db.collection('usernames').findOne({ _id: uid }))) return false
  const isUnset = { $eq: [{ $type: `$${field}` }, 'missing'] }
  const after = await db.collection('userProfiles').findOneAndUpdate(
    { _id: uid },
    [{ $set: { [field]: { $cond: [isUnset, { $literal: value }, `$${field}`] } } }],
    { upsert: true, returnDocument: 'after' }
  )
  return after[field] === value
}

// Screen a user's uploaded avatar, or their Google account photo. Their owner can
// change either one at any time, so the check is made on a copy only the server
// can write. Returns { verdict, url }: `url` is the copy's when it passed, and null
// when it didn't (the copy is deleted). Throws when the copy can't be made.
async function screenPhoto(uid, photoUrl) {
  const copy = isGooglePhotoUrl(photoUrl) ? copyGooglePhoto : copyProfilePhoto
  const url = await copy(photoUrl, uid)
  const verdict = await moderateImage(url, 'profile.photo')
  if (verdict.allowed) return { verdict, url }
  await deleteApprovedPhoto(url, uid)
  return { verdict, url: null }
}

async function approveAuthName(db, uid, displayName, { dryRun }) {
  const name = displayName.trim()
  if (!name || name.length > DISPLAY_NAME_MAX_LENGTH) return 'rejected'
  if (dryRun) return 'to check'
  const verdict = await moderateText(name, 'displayName')
  // moderateText lets text through when its classifier is down. Nobody is
  // waiting on this name, so leave it unapproved instead.
  if (verdict.source === 'error') return 'failed'
  if (!verdict.allowed) return 'rejected'
  return (await setPublicFieldIfUnset(db, uid, 'publicName', name)) ? 'approved' : 'already set'
}

async function approveAuthPhoto(db, uid, photoURL, { dryRun, chargeQuota }) {
  if (!isGooglePhotoUrl(photoURL) && profilePhotoUrlError(photoURL, uid)) return 'unsupported'
  if (dryRun) return 'to check'
  if (chargeQuota) {
    const quota = await checkPaidQuota(uid, VISION_QUOTA)
    if (quota === 'over') return 'over quota'
    if (quota === 'unavailable') return 'failed'
  }
  const { verdict, url } = await screenPhoto(uid, photoURL)
  if (!url) return verdict.source === 'error' ? 'failed' : 'rejected'
  if (await setPublicFieldIfUnset(db, uid, 'publicPhotoURL', url)) return 'approved'
  await deleteApprovedPhoto(url, uid)
  return 'already set'
}

// Screen the name and photo on a Firebase Auth record and publish what passes,
// for a user who has nothing published yet. Quiet: a rejection is only reported
// back to the caller, with no error for the user and no automod record. Returns
// what happened to each: { name, photo }.
async function approveAuthRecord(db, { uid, displayName, photoURL }, options = {}) {
  if (!displayName && !photoURL) return { name: 'none', photo: 'none' }
  const profile = (await db.collection('userProfiles').findOne({ _id: uid })) || {}
  const run = async (field, value, approve) => {
    if (field in profile) return 'already set'
    if (!value) return 'none'
    try {
      return await approve(db, uid, value, options)
    } catch (err) {
      console.error(`approveAuthRecord: ${field} failed for ${uid}:`, err.message)
      return 'failed'
    }
  }
  return {
    name: await run('publicName', displayName, approveAuthName),
    photo: await run('publicPhotoURL', photoURL, approveAuthPhoto),
  }
}

// A Google account arrives with a photo its owner never sent through the API.
// The create-username page shows it with a Remove button, and when the user keeps
// it, screen it and publish a copy. The Google name is never published from
// here: the page puts it in the display name box, and only what the user submits
// from that box goes public, through /updateDisplayName. Never throws: the user
// isn't waiting on this.
async function approveSignupPhoto(db, uid) {
  try {
    const { photoURL } = await getAuth().getUser(uid)
    await approveAuthRecord(db, { uid, photoURL }, { chargeQuota: true })
  } catch (err) {
    console.error(`approveSignupPhoto failed for ${uid}:`, err.message)
  }
}

module.exports = {
  DISPLAY_NAME_MAX_LENGTH,
  setPublicField,
  screenPhoto,
  approveAuthRecord,
  approveSignupPhoto,
}
