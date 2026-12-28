// Whether this browser had a signed-in user last time. Firebase needs a moment
// at startup to restore a session (it reads IndexedDB, then asks Google for the
// account), and pages don't wait for it. This says what to show, and which
// requests to hold, until it answers. It's only a guess: anything that has to be
// right, like PrivateRoute, uses AuthContext's `authLoading`.
//
// src/early.ts reads it too, before the app has loaded.
const KEY = 'prepify:signed-in'

export const wasSignedIn = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    // Storage is blocked. Wait for Firebase, which is always correct.
    return true
  }
}

export const rememberSignedIn = (signedIn: boolean): void => {
  try {
    if (signedIn) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Storage is blocked; wasSignedIn() then waits for Firebase.
  }
}
