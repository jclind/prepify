// Shared mock state for the firebase-admin modular API. Production code imports
// the v14 modular entry points ('firebase-admin/app', 'firebase-admin/auth',
// 'firebase-admin/storage'), each auto-mocked by the sibling files in
// __mocks__/firebase-admin/. Those submodule mocks require THIS file (by relative
// path — same module-registry entry Jest serves for require('firebase-admin')),
// so the jest.fn instances here are the single source of truth: tests keep
// requiring 'firebase-admin' and tuning behavior through the __ handles below,
// exactly as they did against the pre-v14 namespaced mock.
const deleteFile = jest.fn().mockResolvedValue([{}])

// Extra custom claims merged into the decoded token. Default: none, so existing
// tests see a plain { uid: 'test-uid' } (non-admin). Admin tests call
// __setClaims({ admin: true }); __resetClaims() restores the default. The module
// registry is per test file, so this state never leaks between suites.
let extraClaims = {}

// Firebase user registry for getUser / getUserByEmail (used by the admin user
// routes). Default: a single entry for the authenticated test uid so detail
// lookups resolve. Tests add targets via __setUsers([{ uid, email, admin }]).
const DEFAULT_USERS = [{ uid: 'test-uid', email: 'admin@test.dev' }]
let users = DEFAULT_USERS

function toFbUser(u) {
  return {
    uid: u.uid,
    email: u.email || null,
    customClaims: u.admin ? { admin: true } : u.customClaims || null,
    photoURL: u.photoURL || null,
    displayName: u.displayName || null,
  }
}
function notFound() {
  const err = new Error(
    'There is no user record corresponding to the provided identifier.'
  )
  err.code = 'auth/user-not-found'
  return err
}

// Stable auth instance so tests can tune verifyIdToken / getUser via the exported
// handles (getAuth() returns the same object every call). The default
// implementations honor the admin-test state (extraClaims / users registry), so
// the account-page suites (which override __getUser / __verifyIdToken directly)
// and the admin suites (which use the __setClaims / __setUsers setters) both work
// against this one mock.
// auth_time defaults to "just signed in" so routes that need a recent sign-in
// pass; a test sets an older one with __setClaims({ auth_time }). With
// checkRevoked, a uid passed to revokeRefreshTokens fails the way Firebase does.
let revokedUids = new Set()
const verifyIdToken = jest.fn().mockImplementation(async (token, checkRevoked) => {
  const decoded = { uid: 'test-uid', auth_time: Math.floor(Date.now() / 1000), ...extraClaims }
  if (checkRevoked && revokedUids.has(decoded.uid)) {
    const err = new Error('The Firebase ID token has been revoked.')
    err.code = 'auth/id-token-revoked'
    throw err
  }
  return decoded
})
const revokeRefreshTokens = jest.fn().mockImplementation(async uid => {
  revokedUids.add(uid)
})
const getUser = jest.fn().mockImplementation(async uid => {
  const u = users.find(x => x.uid === uid)
  if (!u) throw notFound()
  return toFbUser(u)
})
const getUserByEmail = jest.fn().mockImplementation(async email => {
  const u = users.find(x => x.email === email)
  if (!u) throw notFound()
  return toFbUser(u)
})
// Used by POST /deleteAccount. Resolves by default; tests assert the uid it was
// called with via admin.__deleteUser.
const deleteUser = jest.fn().mockResolvedValue(undefined)
// Used by POST /updatePhoto to set the moderated photoURL. Resolves by default;
// tests assert the (uid, props) it was called with via admin.__updateUser.
const updateUser = jest.fn().mockResolvedValue(undefined)
// Paged user list, for the identity backfill script: one page holding every
// registered user.
const listUsers = jest.fn().mockImplementation(async () => ({ users: users.map(toFbUser) }))
const authInstance = {
  verifyIdToken,
  getUser,
  getUserByEmail,
  deleteUser,
  updateUser,
  listUsers,
  revokeRefreshTokens,
}

// Storage chain used by util/firebaseStorage. Each call is recorded with the
// object path it was made on, so tests can assert (or override) what was
// deleted, copied, or tagged.
// Every file exists unless a test says otherwise.
const fileExists = jest.fn().mockResolvedValue([true])
const copyFile = jest.fn().mockResolvedValue([{}])
const saveFile = jest.fn().mockResolvedValue(undefined)
const setFileMetadata = jest.fn().mockResolvedValue([{}])
const deleteFiles = jest.fn().mockResolvedValue(undefined)
const storageInstance = {
  bucket: jest.fn(() => ({
    file: jest.fn(path => ({
      name: path,
      delete: () => deleteFile(path),
      exists: () => fileExists(path),
      copy: dest => copyFile(path, dest.name),
      save: (data, options) => saveFile(path, data, options),
      setMetadata: metadata => setFileMetadata(path, metadata),
    })),
    deleteFiles,
  })),
}

const admin = {
  __authInstance: authInstance,
  __storageInstance: storageInstance,
  __deleteFile: deleteFile,
  __fileExists: fileExists,
  __copyFile: copyFile,
  __saveFile: saveFile,
  __setFileMetadata: setFileMetadata,
  __deleteFiles: deleteFiles,
  __verifyIdToken: verifyIdToken,
  __getUser: getUser,
  __deleteUser: deleteUser,
  __updateUser: updateUser,
  __revokeRefreshTokens: revokeRefreshTokens,
  __resetRevoked: () => {
    revokedUids = new Set()
  },
  __setClaims: claims => {
    extraClaims = claims
  },
  __resetClaims: () => {
    extraClaims = {}
  },
  // Register Firebase users for getUser/getUserByEmail. Pass [{ uid, email, admin }].
  __setUsers: list => {
    users = list
  },
  __resetUsers: () => {
    users = DEFAULT_USERS
  },
}

module.exports = admin
