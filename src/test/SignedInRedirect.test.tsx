import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import Login from 'src/pages/Login/Login'
import Signup from 'src/pages/Signup/Signup'
import AuthAPI from 'src/api/auth'

vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' } }),
}))
vi.mock('src/api/auth', () => ({ default: { getUsername: vi.fn() } }))
const getUsername = AuthAPI.getUsername as ReturnType<typeof vi.fn>

const from = { pathname: '/recipes/r1', search: '', hash: '' }
// Every page the user was on, in order.
let visited: string[] = []
const Track = () => {
  const { pathname, state } = useLocation()
  visited.push(pathname)
  return <output>{JSON.stringify(state)}</output>
}

const renderAt = (pathname: string) =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[{ pathname, state: { from } }]}>
        <Track />
        <Routes>
          <Route path='/login' element={<Login />} />
          <Route path='/signup' element={<Signup />} />
          <Route path='*' element={null} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  )

const flush = () => act(async () => {})

beforeEach(() => {
  visited = []
  getUsername.mockReset()
})
afterEach(() => vi.useRealTimers())

describe.each(['/login', '/signup'])('signed in on %s', path => {
  it('goes straight to the username page without one, and remembers the way back', async () => {
    getUsername.mockResolvedValue(null)
    renderAt(path)
    await flush()
    expect(new Set(visited)).toEqual(new Set([path, '/create-username']))
    expect(screen.getByText(JSON.stringify({ from }))).toBeInTheDocument()
  })

  it('goes back to the page they came from with one', async () => {
    getUsername.mockResolvedValue('jane')
    renderAt(path)
    await flush()
    expect(visited.at(-1)).toBe('/recipes/r1')
  })

  it('goes on when the check fails', async () => {
    getUsername.mockRejectedValue(new Error('API down'))
    renderAt(path)
    await flush()
    expect(visited.at(-1)).toBe('/recipes/r1')
  })

  it('goes on when the check takes too long', async () => {
    vi.useFakeTimers()
    getUsername.mockReturnValue(new Promise(() => {}))
    renderAt(path)
    expect(visited.at(-1)).toBe(path)
    await act(async () => vi.advanceTimersByTime(3000))
    expect(visited.at(-1)).toBe('/recipes/r1')
  })
})
