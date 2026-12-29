import React, {
  FC,
  ReactNode,
  useState,
  useEffect,
  useContext,
  useCallback,
  useMemo,
  useRef,
} from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import {
  signOut,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  UserCredential,
  verifyBeforeUpdateEmail,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  updatePassword,
} from 'firebase/auth'

import { useLocation, useNavigate } from 'react-router-dom'
import AuthAPI from 'src/api/auth'
import { ErrorWithData } from 'src/util/ErrorWithData'
import { setSentryUser } from 'src/util/sentry'
import { authErrorMessage } from 'src/util/authErrors'
import { loadStorage } from 'src/util/saveCode'
import { pickReauthMethod } from 'src/util/reauthMethod'
import { googlePopupResolver } from 'src/util/googlePopup'
import { rememberSignedIn, wasSignedIn } from 'src/util/signedInHint'

export function useAuth() {
  return useContext(AuthContext)
}

type AuthContextValueType = {
  user: UserCredential['user'] | null
  isAdmin: boolean
  // How this session signed in ('google.com', 'password', ...), from the ID
  // token, or null before it's known. Pick the reauth method with
  // pickReauthMethod(providerIds, signInProvider).
  signInProvider: string | null
  logout: () => void
  signInWithGoogle: (setError: (val: string) => void) => void
  signInDefault: (
    email: string,
    password: string,
    remember: boolean,
    setLoading: (val: boolean) => void,
    setError: (val: string) => void
  ) => void
  signUp: (
    email: string,
    password: string,
    setLoading: (val: boolean) => void,
    setError: (val: string) => void
  ) => void
  forgotPassword: (
    email: string,
    setLoading: (val: boolean) => void,
    setSuccess: (val: string) => void,
    setError: (val: string) => void
  ) => void
  // Firebase hasn't said yet who's signed in. Pages render anyway, so anything
  // that redirects or needs a real answer has to check this.
  authLoading: boolean
  // The same, but only in a browser that was signed in last time. For what to
  // show meanwhile: a visitor gets the signed-out page at once, and a returning
  // user gets a placeholder instead of a flash of "Log in".
  authPending: boolean
  updateProfileData: (data: {
    displayName?: string
    username?: string
    imgFile?: File | null
    email?: string
    password?: string
  }) => Promise<void>
  // `oldPass` is needed only when the reauth method is 'password'; a Google
  // reauth confirms through a popup instead.
  changePassword: (oldPass: string | undefined, newPass: string) => Promise<void>
  // Reauthenticates, then deletes the user's data + Firebase account (server
  // cascade) and signs out. `password` is needed only when the reauth method is
  // 'password'; otherwise the user confirms through a Google popup.
  deleteAccount: (password?: string) => Promise<void>
}

type AuthProviderProps = {
  children: ReactNode
}

const AuthContext = React.createContext<AuthContextValueType | null>(null)

const AuthProvider: FC<AuthProviderProps> = ({ children }) => {
  // getAuth() is resolved here rather than at module scope so that merely
  // importing this module (e.g. for the useAuth hook, as ReportControl does)
  // never triggers Firebase init — which would throw in environments/tests
  // where no Firebase app has been created. Memoized so it's resolved once and
  // stays a stable reference: the handlers below close over `auth` in their
  // useCallback deps, and a fresh `auth` each render would bust those (and the
  // value memo) needlessly.
  const auth = useMemo(() => getAuth(), [])
  const [user, setUser] = useState<UserCredential['user'] | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [signInProvider, setSignInProvider] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [expectUser] = useState(wasSignedIn)

  const navigate = useNavigate()
  const location = useLocation()
  const { pathname } = location
  const locationRef = useRef(location)
  locationRef.current = location
  // Read through the context, not useQueryClient(), so the provider still works
  // where no QueryClientProvider is mounted (some tests).
  const queryClient = useContext(QueryClientContext)
  // The uid of the last auth state seen; undefined until the first one.
  const lastUidRef = useRef<string | null | undefined>(undefined)

  const logout = useCallback(() => {
    signOut(auth)
      .then(() => {
        navigate('/')
      })
      .catch(err => {
        console.error('sign out NOT success,', err)
      })
  }, [auth, navigate])
  const signInWithGoogle = useCallback((setError: (val: string) => void) => {
    const provider = new GoogleAuthProvider()

    signInWithPopup(auth, provider, googlePopupResolver)
      // The login and signup pages send a signed-in user on, so there's no
      // navigating here.
      .catch(err => {
        // authErrorMessage returns '' for benign cases (e.g. the user closing
        // the popup), so only surface a banner when there's something to say.
        const message = authErrorMessage(err.code)
        if (message) setError(message)
      })
  }, [auth])
  const signInDefault = useCallback((
    email: string,
    password: string,
    remember: boolean,
    setLoading: (val: boolean) => void,
    setError: (val: string) => void
  ) => {
    if (!email) {
      return setError('Please enter your email.')
    } else if (!password) {
      return setError('Please enter your password.')
    }
    setLoading(true)
    // "Remember me" → keep the session across browser restarts (local), else
    // drop it when the tab/window closes (session). Local matches Firebase's
    // default, so leaving the box checked preserves prior behavior.
    setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence
    )
      .then(() => signInWithEmailAndPassword(auth, email, password))
      .then(userCredential => {
        setUser(userCredential.user)
      })
      .catch(err => {
        setLoading(false)
        setError(authErrorMessage(err.code))
      })
  }, [auth])
  const signUp = useCallback((
    email: string,
    password: string,
    setLoading: (val: boolean) => void,
    setError: (val: string) => void
  ) => {
    if (!email) {
      return setError('Please enter your email.')
    } else if (!password) {
      return setError('Please enter your password.')
    }
    setLoading(true)
    createUserWithEmailAndPassword(auth, email, password)
      .then(cred => {
        setUser(cred.user)
        setLoading(false)
        // Username + optional profile details (display name, bio, location) are
        // collected on the onboarding step. The post-auth redirect also funnels
        // username-less Google sign-ins here, so both paths share one page.
        navigate('/create-username', {
          replace: true,
          state: locationRef.current.state,
        })
      })
      .catch(err => {
        setLoading(false)
        setError(authErrorMessage(err.code))
      })
  }, [auth, navigate])
  const forgotPassword = useCallback((
    email: string,
    setLoading: (val: boolean) => void,
    setSuccess: (val: string) => void,
    setError: (val: string) => void
  ) => {
    if (!email) {
      return setError('Please enter your email.')
    }
    setLoading(true)
    sendPasswordResetEmail(auth, email)
      .then(() => {
        setLoading(false)
        setSuccess('Email sent! Check your inbox for instructions.')
      })
      .catch(err => {
        setLoading(false)
        // Don't reveal whether an email is registered: a missing account still
        // shows the same "email sent" confirmation. Only genuinely actionable
        // problems (bad email format, network, rate-limit) surface an error.
        if (err.code === 'auth/user-not-found') {
          setSuccess('Email sent! Check your inbox for instructions.')
        } else {
          setError(authErrorMessage(err.code))
        }
      })
  }, [auth])

  // Confirms it's really the user before a sensitive change, with the method
  // pickReauthMethod chooses: the password, or a Google popup. The password is
  // checked here rather than by the caller so every path enforces it.
  const reauthenticate = useCallback(async (
    password: string | undefined,
    missingPasswordMessage: string
  ) => {
    if (!user) return
    const providers = user.providerData.map(p => p.providerId)
    if (pickReauthMethod(providers, signInProvider) === 'google') {
      await reauthenticateWithPopup(user, new GoogleAuthProvider(), googlePopupResolver)
      return
    }
    if (!password) {
      throw new ErrorWithData('password-required', missingPasswordMessage)
    }
    if (!user.email) {
      throw new ErrorWithData(
        'no-email',
        'This account has no email to reauthenticate with.'
      )
    }
    const credential = EmailAuthProvider.credential(user.email, password)
    await reauthenticateWithCredential(user, credential)
  }, [user, signInProvider])

  // Avatar intent is encoded in imgFile: a File uploads + sets a new photo,
  // `null` explicitly clears it, and `undefined` (the key omitted) leaves the
  // existing photo untouched. Likewise an omitted displayName is left as-is. This
  // lets an email-only or name-only save run without clobbering the avatar.
  const updateProfileData = useCallback(async (data: {
    displayName?: string
    username?: string
    imgFile?: File | null
    email?: string
    password?: string
  }) => {
    if (user) {
      const { displayName, username, imgFile, email, password } = data

      // Confirm it's the user before anything else. A Google popup has to open
      // while the click that asked for it still counts, so no network wait can
      // come first or the browser blocks it.
      const emailChanged = !!email && !!user.email && email !== user.email
      if (emailChanged) {
        await reauthenticate(password, 'Password Is Required For Reauthentication')
      }

      // The new photoURL: the uploaded image's download URL, '' to clear, or
      // undefined to leave it untouched.
      let newPhotoURL: string | undefined
      if (imgFile) {
        const { getDownloadURL, getStorage, ref, uploadBytes } = await loadStorage()
        const storage = getStorage()
        // Key the storage path by uid (not the original filename) so two users
        // who upload a file of the same name can't overwrite each other's photo.
        // No extension, so a re-upload always replaces the same object rather
        // than orphaning the old one (Firebase serves the stored content-type).
        const profilePhotosRef = ref(storage, `profilePhotos/${user.uid}`)
        await uploadBytes(profilePhotosRef, imgFile)
        newPhotoURL = await getDownloadURL(profilePhotosRef)
      } else if (imgFile === null) {
        newPhotoURL = ''
      }

      // Apply the photo through the SERVER so it gets moderated before it's set
      // on the Firebase Auth profile (an unmoderated photoURL can't be written
      // client-side anymore). A rejected image throws here — before any other
      // profile field is written — and the form surfaces the moderation error.
      // reload() then refreshes the local user so the new (or cleared) photoURL
      // is reflected immediately, as the old client-side updateProfile did.
      if (newPhotoURL !== undefined) {
        await AuthAPI.updatePhoto(newPhotoURL)
        await user.reload()
      }

      if (username && username !== (await AuthAPI.getUsername())) {
        await AuthAPI.setUsername(username)
      }
      if (emailChanged) {
        // Sends a verification link to the NEW address; the email only actually
        // changes once the user clicks it. This is required when Firebase's
        // email-enumeration protection is on (plain updateEmail throws there),
        // and it matches the "check your inbox to verify it" copy the UI shows.
        await verifyBeforeUpdateEmail(user, email)
      }

      // Apply the displayName through the SERVER so it gets moderated before it's
      // set on the Firebase Auth profile (like the photo above — the client no
      // longer writes displayName directly). A rejected name throws here and the
      // form surfaces the moderation error; reload() refreshes the local user.
      if (displayName !== undefined) {
        await AuthAPI.updateDisplayName(displayName)
        await user.reload()
      }
    }
  }, [user, reauthenticate])
  const changePassword = useCallback(async (oldPass: string | undefined, newPass: string) => {
    if (user && user.email) {
      await reauthenticate(oldPass, 'Current Password Is Required')
      await updatePassword(user, newPass)
    }
  }, [user, reauthenticate])
  const deleteAccount = useCallback(async (password?: string) => {
    if (!user) return
    // Firebase requires a recent login before a destructive op.
    await reauthenticate(password, 'Password Is Required To Delete Your Account')
    // The server refuses a token from a sign-in more than five minutes old
    // (REAUTH_REQUIRED). Force a new token now so the http interceptor's
    // getIdToken() attaches one that carries this reauth's auth_time.
    await user.getIdToken(true)

    // Server cascades the Mongo data and deletes the Firebase auth account.
    await AuthAPI.deleteAccount()

    // The auth account no longer exists; clear local state and leave.
    await signOut(auth)
    navigate('/')
  }, [user, auth, navigate, reauthenticate])

  // Check for auth status on page load
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async userInstance => {
      // Attribute Sentry error reports to the signed-in account (cleared on
      // logout). No-ops when Sentry is disabled.
      setSentryUser(userInstance ? { uid: userInstance.uid } : null)
      // Some responses depend on who's asking (an admin, or an author viewing
      // their own private profile, gets real photos others don't). When the
      // account changes, drop cached data so the next viewer never sees the
      // last one's, even briefly. resetQueries also refetches what's on screen.
      const uid = userInstance?.uid ?? null
      // Before the first answer, pages load as whoever wasSignedIn() expects:
      // null for a visitor. If that was wrong, what they fetched was too.
      const previousUid =
        lastUidRef.current === undefined && !expectUser ? null : lastUidRef.current
      if (previousUid !== undefined && previousUid !== uid) {
        void queryClient?.resetQueries()
      }
      lastUidRef.current = uid
      rememberSignedIn(!!uid)
      if (userInstance) {
        setUser(userInstance)
        // Read the admin custom claim off the verified ID token. Mirrors the
        // server's req.isAdmin so the client can gate admin-only UI/routes.
        try {
          const tokenResult = await userInstance.getIdTokenResult()
          setIsAdmin(tokenResult.claims.admin === true)
          setSignInProvider(tokenResult.signInProvider)
        } catch {
          setIsAdmin(false)
          setSignInProvider(null)
        }
      } else {
        setUser(null)
        setIsAdmin(false)
        setSignInProvider(null)
      }
      setLoading(false)
    })

    return () => unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Check if user has username after auth is loaded and user exists. A failed
  // lookup leaves a username-less user (e.g. a fresh Google sign-in) stranded
  // without the redirect, so retry transient failures with backoff before
  // giving up rather than surfacing a non-actionable error to the user.
  //
  // Runs again on every page until the answer is in, so a user with no username
  // who leaves /create-username with Back is sent back to it. That page does its
  // own check.
  // The user object, not the uid: signing in again gets a new one, and a new check.
  const usernameSettledForRef = useRef<typeof user>(null)
  // Set when a full round of attempts failed for this user, so later pages
  // check once instead of three times while the API is down.
  const usernameFailedForRef = useRef<typeof user>(null)
  useEffect(() => {
    if (loading || !user || !user.uid) return
    // The login and signup pages are about to send the user on, and checking from
    // there would forget where to.
    if (['/create-username', '/login', '/signup'].includes(pathname)) return
    if (usernameSettledForRef.current === user) return

    let cancelled = false
    const MAX_ATTEMPTS = usernameFailedForRef.current === user ? 1 : 3
    const BASE_DELAY_MS = 500
    const delay = (ms: number) =>
      new Promise(resolve => setTimeout(resolve, ms))

    const verifyUsername = async () => {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
          const username = await AuthAPI.getUsername()
          if (cancelled) return
          if (username) usernameSettledForRef.current = user
          else
            navigate('/create-username', {
              replace: true,
              state: { from: locationRef.current },
            })
          return
        } catch (err) {
          if (cancelled) return
          if (attempt === MAX_ATTEMPTS) {
            // Not settled: the next page tries again. Settling here let an
            // account with no username reach Create Recipe after a short API
            // outage (DV-P3).
            console.error('Failed to verify username on auth load:', err)
            usernameFailedForRef.current = user
            return
          }
          // Exponential backoff: 500ms, then 1000ms.
          await delay(BASE_DELAY_MS * 2 ** (attempt - 1))
          if (cancelled) return
        }
      }
    }

    verifyUsername()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, pathname])

  // Memoize the context value so consumers (everything under useAuth) don't
  // re-render every time AuthProvider itself re-renders — the identity now only
  // changes when a real input does. The handlers are individually useCallback'd
  // above, so they're stable deps here; without that this memo would never hit.
  const value: AuthContextValueType = useMemo(
    () => ({
      user,
      isAdmin,
      signInProvider,
      logout,
      signInWithGoogle,
      signInDefault,
      signUp,
      forgotPassword,
      authLoading: loading,
      authPending: loading && expectUser,
      updateProfileData,
      changePassword,
      deleteAccount,
    }),
    [
      user,
      isAdmin,
      signInProvider,
      loading,
      expectUser,
      logout,
      signInWithGoogle,
      signInDefault,
      signUp,
      forgotPassword,
      updateProfileData,
      changePassword,
      deleteAccount,
    ]
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export default AuthProvider
