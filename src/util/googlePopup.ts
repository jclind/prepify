import { useEffect } from 'react'
import { browserPopupRedirectResolver, getAuth } from 'firebase/auth'
import type { Auth, PopupRedirectResolver } from 'firebase/auth'

// Google sign-in runs through a hidden iframe from Google, about 135 kB. Given
// to initializeAuth (or by using getAuth), Firebase loads it on every page on
// phones and Safari, and holds back the signed-in state until it's done. So
// src/client/db.ts leaves it out, the popup calls pass it themselves, and only
// the pages with a Google button load it.

type Resolver = { _initialize: (auth: Auth) => Promise<unknown> }

let shared: Resolver | undefined

// Firebase makes its own instance of the class it's given, and the iframe belongs
// to the instance. Returning one shared object from the constructor means the
// iframe loaded by useGooglePopup is the one the popup uses.
export const googlePopupResolver = function () {
  shared ??= new (browserPopupRedirectResolver as unknown as new () => Resolver)()
  return shared
} as unknown as PopupRedirectResolver
// From the second popup on, Firebase finds its cached instance and throws unless
// it's an instance of the class.
Object.defineProperty(googlePopupResolver, Symbol.hasInstance, {
  value: (instance: unknown) => instance !== undefined && instance === shared,
})

// Loads the iframe ahead of the click. Phones and Safari block a popup that
// opens after a wait, so it has to be ready by then.
export const useGooglePopup = (enabled = true): void => {
  useEffect(() => {
    if (!enabled) return
    // Not fatal: the popup call loads it again.
    void Promise.resolve()
      .then(() =>
        new (googlePopupResolver as unknown as new () => Resolver)()._initialize(getAuth())
      )
      .catch(() => {})
  }, [enabled])
}
