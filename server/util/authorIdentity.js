// How long a recipe or review list waits for author names and photos. Past
// this deadline the identity is dropped (the client falls back to
// DefaultAvatar + @username) rather than holding up a page that's ready.
const IDENTITY_LOOKUP_TIMEOUT_MS = 1500

function withTimeout(promise, ms, label = 'lookup') {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Resolve { photoURL, displayName } for a set of author uids, for display on
// content they published. Returns a Map<uid, identity>; a uid missing from it
// renders with the fallback avatar and name.
//
// Both come from userProfiles, which holds only what the server moderated (see
// util/approvedIdentity). Never read them from Firebase Auth here: a client can
// write its own Auth displayName and photoURL without going through the API.
//
// Privacy: a user who switched their profile to private (isPublic === false)
// gets no photo or display name here either, matching /getPublicProfile's 404,
// except to themselves (`viewerUid`) and to admins.
async function resolveAuthorIdentities(db, uids, { viewerUid = null, isAdmin = false } = {}) {
  const byUid = new Map()
  const unique = [...new Set(uids.filter(Boolean))]
  if (unique.length === 0) return byUid

  let profiles
  try {
    profiles = await withTimeout(
      db
        .collection('userProfiles')
        .find({ _id: { $in: unique } }, { projection: { publicName: 1, publicPhotoURL: 1, isPublic: 1 } })
        .toArray(),
      IDENTITY_LOOKUP_TIMEOUT_MS,
      'author identity lookup'
    )
  } catch (err) {
    // Logged so a real outage (avatars silently vanishing everywhere) is visible.
    console.warn('resolveAuthorIdentities: lookup failed, rendering without identities:', err?.message || err)
    return byUid
  }

  for (const p of profiles) {
    if (p.isPublic === false && !isAdmin && p._id !== viewerUid) continue
    byUid.set(p._id, {
      photoURL: p.publicPhotoURL || null,
      displayName: p.publicName || null,
    })
  }
  return byUid
}

module.exports = { IDENTITY_LOOKUP_TIMEOUT_MS, withTimeout, resolveAuthorIdentities }
