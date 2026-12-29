import { useEffect, useState } from 'react'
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

// How long a button waits for the iframe. Past this, a click may as well try.
const WAIT_MS = 8000

// Loads the iframe ahead of the click, and says when a click will work. Phones and
// Safari block a popup that opens after a wait, so a button that opens one stays
// disabled until then.
export const useGooglePopup = (enabled = true): boolean => {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let stopped = false
    const done = () => {
      if (!stopped) setReady(true)
    }
    const timer = setTimeout(done, WAIT_MS)
    // If it fails, the button still works: the popup call loads the iframe again.
    void Promise.resolve()
      .then(() =>
        new (googlePopupResolver as unknown as new () => Resolver)()._initialize(getAuth())
      )
      .then(done, done)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [enabled])
  return ready
}
