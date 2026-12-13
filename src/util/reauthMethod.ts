export type ReauthMethod = 'password' | 'google'

// How to confirm it's really the user before a sensitive change (delete the
// account, change the email or password). Firebase needs a recent sign-in for
// those, and it can be either method linked to the account.
//
// The method matches how the user signed in this session. An account with both
// Google and a password linked, signed in through Google, may not know the
// password at all, so it confirms through Google too. `signInProvider` is the
// ID token's `firebase.sign_in_provider` ('google.com', 'password', 'custom',
// ...), or null before it's known.
export function pickReauthMethod(
  providerIds: string[],
  signInProvider: string | null
): ReauthMethod {
  const hasGoogle = providerIds.includes('google.com')
  const hasPassword = providerIds.includes('password')
  if (hasGoogle && (!hasPassword || signInProvider === 'google.com')) {
    return 'google'
  }
  if (hasPassword) return 'password'
  return 'google'
}

// The message for a Google reauth popup that didn't confirm, or undefined when
// the error isn't one of those. Only for a Google reauth: from a password
// reauth, 'auth/invalid-credential' means a wrong password.
export function googleReauthError(code: string | undefined): string | undefined {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Reauthentication was cancelled.'
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
    // Google's answer didn't check out (an expired or bad sign-in).
    case 'auth/invalid-credential':
      return "Google couldn't confirm it's you. Try again."
    case 'auth/user-mismatch':
      return "That Google account isn't the one you're signed in with. Pick the same account and try again."
    default:
      return undefined
  }
}
