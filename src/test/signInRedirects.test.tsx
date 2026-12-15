import React from 'react'
import { vi, Mock } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import PrivateRoute from 'src/Components/PrivateRoute'
import Login from 'src/pages/Login/Login'
import Signup from 'src/pages/Signup/Signup'
import { useAuth } from 'src/context/AuthContext'
import { returnPath } from 'src/util/returnPath'

vi.mock('src/context/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('src/api/auth', () => ({
  default: { getUsername: vi.fn().mockResolvedValue('jane') },
}))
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

describe('signing in from a private page', () => {
  beforeEach(() => signedIn(false))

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
