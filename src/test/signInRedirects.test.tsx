import React from 'react'
import { vi, Mock } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import {
  createMemoryRouter,
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
  useLocation,
} from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import PrivateRoute from 'src/Components/PrivateRoute'
import Login from 'src/pages/Login/Login'
import Signup from 'src/pages/Signup/Signup'
import AuthAPI from 'src/api/auth'
import { useAuth } from 'src/context/AuthContext'
import { returnPath } from 'src/util/returnPath'

vi.mock('src/context/AuthContext', () => ({ useAuth: vi.fn() }))
// PrivateRoute shows the header while it waits; this file is about where it goes.
vi.mock('src/Components/Layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('src/api/auth', () => ({
  default: { getUsername: vi.fn().mockResolvedValue('jane') },
}))
const getUsername = AuthAPI.getUsername as ReturnType<typeof vi.fn>
const signedIn = (yes: boolean) =>
  (useAuth as unknown as Mock).mockReturnValue({ user: yes ? { uid: 'u1' } : null })

// A home page, then a private page the visitor isn't signed in for.
const openPrivatePage = () => {
  const router = createMemoryRouter(
    [
      { path: '/', element: <div>HOME</div> },
      { path: '/login', element: <Login /> },
      { path: '/signup', element: <Signup /> },
      {
        element: <PrivateRoute />,
        children: [{ path: '/account/drafts', element: <div>DRAFTS</div> }],
      },
    ],
    { initialEntries: ['/', '/account/drafts?page=2'], initialIndex: 1 }
  )
  const ui = () => (
    <HelmetProvider>
      <RouterProvider router={router} />
    </HelmetProvider>
  )
  const view = render(ui())
  return {
    router,
    // Re-render every page with the new auth state, as the context would.
    signIn: async () => {
      signedIn(true)
      await router.navigate('.', { replace: true, state: router.state.location.state })
      view.rerender(ui())
    },
  }
}

describe('before Firebase says who is signed in', () => {
  it('holds a private page instead of sending the user to log in', () => {
    ;(useAuth as unknown as Mock).mockReturnValue({ user: null, authLoading: true })
    const { router } = openPrivatePage()
    expect(router.state.location.pathname).toBe('/account/drafts')
    expect(screen.getByRole('status', { name: 'Loading page' })).toBeInTheDocument()
  })
})

describe('signing in from a private page', () => {
  beforeEach(() => {
    signedIn(false)
    getUsername.mockReset().mockResolvedValue('jane')
  })

  it('comes back to that page, query string included', async () => {
    const { router, signIn } = openPrivatePage()
    expect(await screen.findByText('Welcome back')).toBeInTheDocument()

    await signIn()
    expect(await screen.findByText('DRAFTS')).toBeInTheDocument()
    expect(router.state.location).toMatchObject({
      pathname: '/account/drafts',
      search: '?page=2',
    })
  })

  it('comes back after switching to the sign-up page too', async () => {
    const { router, signIn } = openPrivatePage()
    fireEvent.click(await screen.findByRole('link', { name: 'Sign up' }))
    expect(
      await screen.findByRole('heading', { name: 'Create your account' })
    ).toBeInTheDocument()

    await signIn()
    expect(await screen.findByText('DRAFTS')).toBeInTheDocument()

    // And Back goes home, not through the login page.
    await router.navigate(-1)
    expect(await screen.findByText('HOME')).toBeInTheDocument()
  })

  it('leaves Back working: it goes home instead of bouncing to login again', async () => {
    const { router } = openPrivatePage()
    await screen.findByText('Welcome back')

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.getByText('HOME')).toBeInTheDocument()
  })
})

describe('returnPath', () => {
  it('keeps a path on this site', () => {
    expect(
      returnPath({ from: { pathname: '/recipes/1', search: '?a=b', hash: '#reviews' } })
    ).toBe('/recipes/1?a=b#reviews')
  })

  it.each([
    [null],
    [{}],
    [{ from: 'https://evil.test' }],
    [{ from: { pathname: 'https://evil.test' } }],
    [{ from: { pathname: '//evil.test' } }],
    [{ from: { pathname: '/\\\\evil.test' } }],
    [{ from: { pathname: '/login' } }],
    [{ from: { pathname: '/create-username' } }],
  ])('goes home for %j', state => {
    expect(returnPath(state)).toBe('/')
  })
})

describe('signed in on /login', () => {
  const from = { pathname: '/recipes/r1', search: '', hash: '' }
  let visited: string[] = []

  const Track = () => {
    const { pathname, state } = useLocation()
    visited.push(pathname)
    return <output>{JSON.stringify(state)}</output>
  }

  const renderLogin = () =>
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
          <Track />
          <Routes>
            <Route path='/login' element={<Login />} />
            <Route path='*' element={null} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    )

  const flush = () => act(async () => {})

  beforeEach(() => {
    visited = []
    signedIn(true)
    getUsername.mockReset()
  })

  afterEach(() => vi.useRealTimers())

  it('goes straight to the username page without one, and remembers the way back', async () => {
    getUsername.mockResolvedValue(null)
    renderLogin()
    await flush()
    expect(new Set(visited)).toEqual(new Set(['/login', '/create-username']))
    expect(screen.getByText(JSON.stringify({ from }))).toBeInTheDocument()
  })

  it('goes on when the check fails', async () => {
    getUsername.mockRejectedValue(new Error('API down'))
    renderLogin()
    await flush()
    expect(visited.at(-1)).toBe('/recipes/r1')
  })

  it('goes on when the check takes too long', async () => {
    vi.useFakeTimers()
    getUsername.mockReturnValue(new Promise(() => {}))
    renderLogin()
    expect(visited.at(-1)).toBe('/login')
    await act(async () => vi.advanceTimersByTime(3000))
    expect(visited.at(-1)).toBe('/recipes/r1')
  })
})

// A click before Google's iframe is in opens the popup late, and phones block it.
describe.each([
  ['log in', <Login />, 'Continue with Google'],
  ['sign up', <Signup />, 'Sign up with Google'],
])('the Google button on the %s page', (_, page, name) => {
  it('waits until a click can open the popup', async () => {
    signedIn(false)
    render(
      <HelmetProvider>
        <MemoryRouter>{page}</MemoryRouter>
      </HelmetProvider>
    )
    expect(screen.getByRole('button', { name })).toBeDisabled()
    // Here the iframe can't load, which mustn't leave the button dead.
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled())
  })
})
