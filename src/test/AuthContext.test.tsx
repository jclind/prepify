import React, { ReactNode } from 'react'
import { vi } from 'vitest'
import { renderHook, render, screen, act, waitFor, fireEvent } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'

// The reauthentication + account-deletion flows in AuthContext are the riskiest
// code in the settings overhaul (silent data loss / account removal), but until
// now were only ever *mocked* by the section tests. These exercise the real
// provider logic with Firebase stubbed out.

import {
  getAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  verifyBeforeUpdateEmail,
  updatePassword,
  updateProfile,
  signOut,
  EmailAuthProvider,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth'
import { uploadBytes, getDownloadURL } from 'firebase/storage'
import AuthAPI from 'src/api/auth'
import AuthProvider, { useAuth } from 'src/context/AuthContext'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Mutable holder the onAuthStateChanged stub reads, so each test can sign in a
// password-based or Google-based user before rendering.
const h = vi.hoisted(() => ({ authUser: null as any, authCb: null as null | ((u: any) => void) }))

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({
    onAuthStateChanged: (cb: (u: any) => void) => {
      h.authCb = cb
      cb(h.authUser)
      return () => {}
    },
    currentUser: h.authUser,
  })),
  signOut: vi.fn().mockResolvedValue(undefined),
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  setPersistence: vi.fn().mockResolvedValue(undefined),
  // Sentinel values — the provider only passes these through to setPersistence.
  browserLocalPersistence: { type: 'LOCAL' },
  browserSessionPersistence: { type: 'SESSION' },
  updateProfile: vi.fn().mockResolvedValue(undefined),
  verifyBeforeUpdateEmail: vi.fn().mockResolvedValue(undefined),
  reauthenticateWithCredential: vi.fn().mockResolvedValue(undefined),
  reauthenticateWithPopup: vi.fn().mockResolvedValue(undefined),
  updatePassword: vi.fn().mockResolvedValue(undefined),
  EmailAuthProvider: { credential: vi.fn().mockReturnValue('fake-cred') },
}))

vi.mock('firebase/storage', () => ({
  getStorage: vi.fn().mockReturnValue({}),
  ref: vi.fn().mockReturnValue('photo-ref'),
  uploadBytes: vi.fn().mockResolvedValue(undefined),
  getDownloadURL: vi.fn().mockResolvedValue('https://cdn/new-photo.png'),
}))

const navigateMock = vi.fn()
vi.mock('react-router-dom', async importOriginal => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('src/api/auth', () => ({
  default: {
    getUsername: vi.fn().mockResolvedValue('johndoe'),
    setUsername: vi.fn().mockResolvedValue(undefined),
    updatePhoto: vi.fn().mockResolvedValue(undefined),
    updateDisplayName: vi.fn().mockResolvedValue(undefined),
    deleteAccount: vi.fn().mockResolvedValue(undefined),
    checkUsernameAvailability: vi.fn().mockResolvedValue(true),
  },
}))

const makeUser = (overrides: Record<string, any> = {}) => ({
  uid: 'u1',
  email: 'john@example.com',
  displayName: 'John',
  photoURL: '',
  providerData: [{ providerId: 'password' }],
  reload: vi.fn().mockResolvedValue(undefined),
  getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
  getIdToken: vi.fn().mockResolvedValue('fresh-token'),
  ...overrides,
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <AuthProvider>{children}</AuthProvider>
  </MemoryRouter>
)

// Renders the provider and waits for onAuthStateChanged to settle the user, so
// the context value (which is gated behind `loading`) is available.
const mountAuth = async (user: any) => {
  h.authUser = user
  const { result } = renderHook(() => useAuth(), { wrapper })
  await waitFor(() => expect(result.current).not.toBeNull())
  await waitFor(() => expect(result.current!.user).not.toBeNull())
  return result
}

beforeEach(() => {
  vi.clearAllMocks()
  ;(AuthAPI.getUsername as ReturnType<typeof vi.fn>).mockResolvedValue('johndoe')
})

// ─── changePassword ───────────────────────────────────────────────────────────

describe('AuthContext — changePassword', () => {
  it('reauthenticates with the old password before updating to the new one', async () => {
    const result = await mountAuth(makeUser())

    await act(async () => {
      await result.current!.changePassword('oldpass', 'newpass1')
    })

    expect(EmailAuthProvider.credential).toHaveBeenCalledWith(
      'john@example.com',
      'oldpass'
    )
    expect(reauthenticateWithCredential).toHaveBeenCalledWith(
      h.authUser,
      'fake-cred'
    )
    expect(updatePassword).toHaveBeenCalledWith(h.authUser, 'newpass1')
  })
})

// ─── deleteAccount ────────────────────────────────────────────────────────────

describe('AuthContext — deleteAccount (password account)', () => {
  it('throws password-required and never calls the server when no password is given', async () => {
    const result = await mountAuth(makeUser())

    await act(async () => {
      await expect(result.current!.deleteAccount()).rejects.toMatchObject({
        code: 'password-required',
      })
    })

    expect(reauthenticateWithCredential).not.toHaveBeenCalled()
    expect(AuthAPI.deleteAccount).not.toHaveBeenCalled()
  })

  // The server refuses a token from an old sign-in (REAUTH_REQUIRED), so the
  // token sent with the delete has to be minted after the reauth.
  it('forces a fresh ID token after reauth, deletes server-side, signs out and navigates home', async () => {
    const user = makeUser()
    const result = await mountAuth(user)

    await act(async () => {
      await result.current!.deleteAccount('hunter2')
    })

    expect(EmailAuthProvider.credential).toHaveBeenCalledWith(
      'john@example.com',
      'hunter2'
    )
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    const reauthAt = (reauthenticateWithCredential as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0]
    const refreshAt = user.getIdToken.mock.invocationCallOrder[0]
    const deleteAt = (AuthAPI.deleteAccount as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0]
    expect(reauthAt).toBeLessThan(refreshAt)
    expect(refreshAt).toBeLessThan(deleteAt)
    expect(signOut).toHaveBeenCalled()
    expect(navigateMock).toHaveBeenCalledWith('/')
  })

  it('does not delete server-side if reauthentication fails', async () => {
    ;(reauthenticateWithCredential as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      Object.assign(new Error('wrong'), { code: 'auth/wrong-password' })
    )
    const result = await mountAuth(makeUser())

    await act(async () => {
      await expect(result.current!.deleteAccount('badpass')).rejects.toThrow()
    })

    expect(AuthAPI.deleteAccount).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })
})

describe('AuthContext — deleteAccount (Google account)', () => {
  const googleUser = () =>
    makeUser({ providerData: [{ providerId: 'google.com' }] })

  it('forces a fresh ID token after the popup, deletes server-side and navigates home', async () => {
    const user = googleUser()
    const result = await mountAuth(user)

    await act(async () => {
      await result.current!.deleteAccount()
    })

    expect(reauthenticateWithCredential).not.toHaveBeenCalled()
    expect(user.getIdToken).toHaveBeenCalledWith(true)
    const popupAt = (reauthenticateWithPopup as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0]
    const refreshAt = user.getIdToken.mock.invocationCallOrder[0]
    const deleteAt = (AuthAPI.deleteAccount as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0]
    expect(popupAt).toBeLessThan(refreshAt)
    expect(refreshAt).toBeLessThan(deleteAt)
    expect(navigateMock).toHaveBeenCalledWith('/')
  })
})

// ─── Remember me ──────────────────────────────────────────────────────────────

describe('AuthContext — "remember me"', () => {
  it.each([
    [false, browserSessionPersistence],
    [true, browserLocalPersistence],
  ])('remember=%s picks how long the sign-in lasts', async (remember, persistence) => {
    const result = await mountAuth(makeUser())
    await act(async () => {
      result.current!.signInDefault('john@example.com', 'hunter2', remember, vi.fn(), vi.fn())
    })
    expect(setPersistence).toHaveBeenLastCalledWith(expect.anything(), persistence)
  })
})

// ─── Google + password account ────────────────────────────────────────────────

// An account with both sign-in methods linked confirms with the one used this
// session. Signed in through Google, it may not know the password at all.
describe('AuthContext — an account with Google and a password', () => {
  const bothUser = (signInProvider: string) =>
    makeUser({
      providerData: [{ providerId: 'google.com' }, { providerId: 'password' }],
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: {}, signInProvider }),
    })
  const mountSignedInWith = async (signInProvider: string) => {
    const result = await mountAuth(bothUser(signInProvider))
    await waitFor(() => expect(result.current!.signInProvider).toBe(signInProvider))
    return result
  }

  it('deletes through the Google popup when signed in with Google, no password', async () => {
    const result = await mountSignedInWith('google.com')
    await act(async () => {
      await result.current!.deleteAccount()
    })
    expect(reauthenticateWithPopup).toHaveBeenCalled()
    expect(reauthenticateWithCredential).not.toHaveBeenCalled()
    expect(AuthAPI.deleteAccount).toHaveBeenCalledTimes(1)
  })

  it('changes the password through the Google popup when signed in with Google', async () => {
    const result = await mountSignedInWith('google.com')
    await act(async () => {
      await result.current!.changePassword(undefined, 'newpass1')
    })
    expect(reauthenticateWithPopup).toHaveBeenCalled()
    expect(reauthenticateWithCredential).not.toHaveBeenCalled()
    expect(updatePassword).toHaveBeenCalledWith(h.authUser, 'newpass1')
  })

  it('changes the email through the Google popup when signed in with Google', async () => {
    const result = await mountSignedInWith('google.com')
    await act(async () => {
      await result.current!.updateProfileData({ email: 'new@example.com' })
    })
    expect(reauthenticateWithPopup).toHaveBeenCalled()
    expect(verifyBeforeUpdateEmail).toHaveBeenCalledWith(h.authUser, 'new@example.com')
  })

  it('opens the Google popup before any network wait', async () => {
    // A popup only opens while the click still counts; a slow request first
    // would get it blocked.
    const result = await mountSignedInWith('google.com')
    ;(AuthAPI.getUsername as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}))
    act(() => {
      void result.current!.updateProfileData({
        email: 'new@example.com',
        username: 'someone-else',
      })
    })
    await waitFor(() => expect(reauthenticateWithPopup).toHaveBeenCalled())
  })

  it('still asks for the password when signed in with the password', async () => {
    const result = await mountSignedInWith('password')
    await act(async () => {
      await expect(result.current!.deleteAccount()).rejects.toMatchObject({
        code: 'password-required',
      })
    })
    expect(reauthenticateWithPopup).not.toHaveBeenCalled()
    expect(AuthAPI.deleteAccount).not.toHaveBeenCalled()
  })

  it('does not update the password when the Google popup is closed', async () => {
    ;(reauthenticateWithPopup as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' })
    )
    const result = await mountSignedInWith('google.com')
    await act(async () => {
      await expect(
        result.current!.changePassword(undefined, 'newpass1')
      ).rejects.toMatchObject({ code: 'auth/popup-closed-by-user' })
    })
    expect(updatePassword).not.toHaveBeenCalled()
  })
})

// ─── updateProfileData ────────────────────────────────────────────────────────

describe('AuthContext — updateProfileData', () => {
  it('uploads a new avatar and applies its URL through the moderated server endpoint', async () => {
    const result = await mountAuth(makeUser())
    const imgFile = new File(['x'], 'pic.png', { type: 'image/png' })

    await act(async () => {
      await result.current!.updateProfileData({ imgFile })
    })

    expect(uploadBytes).toHaveBeenCalledWith('photo-ref', imgFile)
    expect(getDownloadURL).toHaveBeenCalled()
    // photoURL is now written SERVER-side (so it can be moderated), not via the
    // client Firebase updateProfile; the local user is reloaded to reflect it.
    expect(AuthAPI.updatePhoto).toHaveBeenCalledWith('https://cdn/new-photo.png')
    expect(h.authUser.reload).toHaveBeenCalled()
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('writes displayName through the server endpoint (moderated) and leaves the photo endpoint untouched', async () => {
    const user = makeUser()
    const result = await mountAuth(user)

    await act(async () => {
      await result.current!.updateProfileData({ displayName: 'Jane' })
    })

    // displayName now goes through the moderated server endpoint, not the client
    // Firebase updateProfile; the local user is reloaded to reflect it.
    expect(AuthAPI.updateDisplayName).toHaveBeenCalledWith('Jane')
    expect(user.reload).toHaveBeenCalled()
    expect(updateProfile).not.toHaveBeenCalled()
    expect(AuthAPI.updatePhoto).not.toHaveBeenCalled()
  })

  it('renames the username only when it differs from the current one', async () => {
    const result = await mountAuth(makeUser())

    await act(async () => {
      await result.current!.updateProfileData({ username: 'newname' })
    })
    expect(AuthAPI.setUsername).toHaveBeenCalledWith('newname')

    ;(AuthAPI.setUsername as ReturnType<typeof vi.fn>).mockClear()
    await act(async () => {
      await result.current!.updateProfileData({ username: 'johndoe' })
    })
    expect(AuthAPI.setUsername).not.toHaveBeenCalled()
  })

  it('throws password-required and skips the email change when no password is given', async () => {
    const result = await mountAuth(makeUser())

    await act(async () => {
      await expect(
        result.current!.updateProfileData({ email: 'new@example.com' })
      ).rejects.toMatchObject({ code: 'password-required' })
    })

    expect(verifyBeforeUpdateEmail).not.toHaveBeenCalled()
  })

  it('reauthenticates then sends a verification link to the new email', async () => {
    const result = await mountAuth(makeUser())

    await act(async () => {
      await result.current!.updateProfileData({
        email: 'new@example.com',
        password: 'hunter2',
      })
    })

    expect(reauthenticateWithCredential).toHaveBeenCalled()
    expect(verifyBeforeUpdateEmail).toHaveBeenCalledWith(
      h.authUser,
      'new@example.com'
    )
  })
})

// ─── forgotPassword ───────────────────────────────────────────────────────────

describe('AuthContext — forgotPassword', () => {
  it('reports success even for an unregistered email (no account enumeration)', async () => {
    ;(sendPasswordResetEmail as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      Object.assign(new Error('no user'), { code: 'auth/user-not-found' })
    )
    const result = await mountAuth(makeUser())
    const setLoading = vi.fn()
    const setSuccess = vi.fn()
    const setError = vi.fn()

    await act(async () => {
      result.current!.forgotPassword(
        'ghost@example.com',
        setLoading,
        setSuccess,
        setError
      )
    })

    // A missing account shows the same confirmation as a real one — the error
    // callback must never fire for auth/user-not-found.
    expect(setSuccess).toHaveBeenCalledWith(
      'Email sent! Check your inbox for instructions.'
    )
    expect(setError).not.toHaveBeenCalled()
    expect(setLoading).toHaveBeenLastCalledWith(false)
  })
})

// ─── cached data across accounts ─────────────────────────────────────────────

describe('AuthContext — switching accounts', () => {
  it('drops cached query data when the signed-in user changes', async () => {
    const client = new QueryClient()
    client.setQueryData(['recipe', 'r1'], { authorPhotoURL: 'https://img.example/private.jpg' })
    h.authUser = makeUser()
    renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <AuthProvider>{children}</AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>
      ),
    })
    // The first auth state (page load) keeps the cache.
    await waitFor(() => expect(h.authCb).not.toBeNull())
    expect(client.getQueryData(['recipe', 'r1'])).toBeDefined()

    await act(async () => {
      h.authCb!(null)
    })
    expect(client.getQueryData(['recipe', 'r1'])).toBeUndefined()
  })
})

// ─── the username step ───────────────────────────────────────────────────────

describe('AuthContext: the username step (CR-P7)', () => {
  const getUsername = AuthAPI.getUsername as ReturnType<typeof vi.fn>

  const renderAt = (path: string) => {
    h.authUser = makeUser()
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Link to='/about'>about</Link>
        </AuthProvider>
      </MemoryRouter>
    )
  }

  it('sends a user with no username there, from every page they go to', async () => {
    getUsername.mockResolvedValue(null)
    renderAt('/recipes')
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: expect.objectContaining({ pathname: '/recipes' }) },
      })
    )

    navigateMock.mockClear()
    fireEvent.click(await screen.findByText('about'))
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: expect.objectContaining({ pathname: '/about' }) },
      })
    )
  })

  it('waits until the login page has sent them on', async () => {
    getUsername.mockResolvedValue(null)
    renderAt('/login')
    const link = await screen.findByText('about')
    await act(async () => {})
    expect(getUsername).not.toHaveBeenCalled()

    fireEvent.click(link)
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: expect.objectContaining({ pathname: '/about' }) },
      })
    )
  })

  it('checks once for a user who has one', async () => {
    renderAt('/recipes')
    await waitFor(() => expect(getUsername).toHaveBeenCalledTimes(1))
    await act(async () => {})

    fireEvent.click(await screen.findByText('about'))
    await act(async () => {})
    expect(getUsername).toHaveBeenCalledTimes(1)
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('checks again on the next page, when the first check failed (DV-P3)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    getUsername.mockRejectedValue(new Error('API down'))
    renderAt('/recipes')
    await waitFor(() => expect(consoleError).toHaveBeenCalled(), { timeout: 4000 })
    expect(navigateMock).not.toHaveBeenCalled()

    getUsername.mockResolvedValue(null)
    fireEvent.click(await screen.findByText('about'))
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: expect.objectContaining({ pathname: '/about' }) },
      })
    )
    consoleError.mockRestore()
  })

  it('checks once per page while the API stays down (Neon on DV-P3)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    getUsername.mockRejectedValue(new Error('API down'))
    renderAt('/recipes')
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(getUsername).toHaveBeenCalledTimes(3)

    fireEvent.click(await screen.findByText('about'))
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(getUsername).toHaveBeenCalledTimes(4)
    consoleError.mockRestore()
  })

  it('checks again after signing in again, when the first check failed', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    getUsername.mockRejectedValue(new Error('API down'))
    renderAt('/recipes')
    await waitFor(() => expect(consoleError).toHaveBeenCalled(), { timeout: 4000 })

    getUsername.mockResolvedValue(null)
    await act(async () => h.authCb!(null))
    await act(async () => h.authCb!(makeUser()))
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/create-username', expect.anything())
    )
    consoleError.mockRestore()
  })

  it('leaves the username page alone', async () => {
    getUsername.mockResolvedValue(null)
    renderAt('/create-username')
    await screen.findByText('about')
    await act(async () => {})
    expect(navigateMock).not.toHaveBeenCalled()
  })
})

// ─── startup ──────────────────────────────────────────────────────────────────

// Pages used to stay blank until Firebase restored the session, which on phones
// included loading Google's sign-in iframe.
describe('AuthContext: before Firebase answers', () => {
  const mountPending = () => {
    ;(getAuth as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      onAuthStateChanged: (cb: (u: any) => void) => {
        h.authCb = cb
        return () => {}
      },
      currentUser: null,
    })
    const client = new QueryClient()
    const reset = vi.spyOn(client, 'resetQueries')
    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <AuthProvider>{children}</AuthProvider>
          </MemoryRouter>
        </QueryClientProvider>
      ),
    })
    return { result, reset }
  }
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('renders the page for a visitor, as signed out', async () => {
    const { result, reset } = mountPending()
    expect(result.current).toMatchObject({ user: null, authLoading: true, authPending: false })

    await act(async () => h.authCb!(null))
    expect(result.current).toMatchObject({ user: null, authLoading: false })
    expect(reset).not.toHaveBeenCalled()
  })

  it('says so when this browser was signed in last time', async () => {
    localStorage.setItem('prepify:signed-in', '1')
    const { result, reset } = mountPending()
    expect(result.current).toMatchObject({ user: null, authPending: true })

    await act(async () => h.authCb!(makeUser()))
    expect(result.current).toMatchObject({ authPending: false, user: { uid: 'u1' } })
    expect(reset).not.toHaveBeenCalled()
  })

  it('refetches what loaded for a visitor when it turns out to be a user', async () => {
    const { reset } = mountPending()
    await act(async () => h.authCb!(makeUser()))
    expect(reset).toHaveBeenCalled()
    expect(localStorage.getItem('prepify:signed-in')).toBe('1')
  })

  // Without "Remember me" the session is this tab's alone.
  it("still expects the user after another tab, signed out, cleared the browser's note", async () => {
    mountPending()
    await act(async () => h.authCb!(makeUser()))
    localStorage.clear()
    expect(mountPending().result.current).toMatchObject({ authPending: true })
  })

  it('forgets the user on sign-out', async () => {
    localStorage.setItem('prepify:signed-in', '1')
    mountPending()
    await act(async () => h.authCb!(null))
    expect(localStorage.getItem('prepify:signed-in')).toBeNull()
    expect(sessionStorage.getItem('prepify:signed-in')).toBeNull()
  })
})
