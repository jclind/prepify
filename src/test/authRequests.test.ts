import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import { getAuth } from 'firebase/auth'
import { http } from 'src/api/http-common'

vi.mock('firebase/auth', () => ({ getAuth: vi.fn() }))

// Records what each request would send, without a network.
let sent: InternalAxiosRequestConfig[] = []
const token = () => sent.at(-1)?.headers.get('Authorization')

let auth: { currentUser: unknown; authStateReady: ReturnType<typeof vi.fn> }
const user = { getIdToken: async () => 'tok' }

beforeEach(() => {
  sent = []
  http.defaults.adapter = async config => {
    sent.push(config)
    return { data: null, status: 200, statusText: 'OK', headers: {}, config }
  }
  auth = {
    currentUser: null,
    // Firebase restores the session.
    authStateReady: vi.fn(async () => {
      auth.currentUser = user
    }),
  }
  vi.mocked(getAuth).mockReturnValue(auth as never)
})
afterEach(() => localStorage.clear())

describe('requests made before the session is restored', () => {
  it('waits for it where a user was signed in, so the token goes along', async () => {
    localStorage.setItem('prepify:signed-in', '1')
    await http.get('api/getRecipe?id=1')
    expect(token()).toBe('Bearer tok')
  })

  it("doesn't hold up a visitor", async () => {
    await http.get('api/getRecipe?id=1')
    expect(auth.authStateReady).not.toHaveBeenCalled()
    expect(token()).toBeFalsy()
  })

  it('never waits or sends a token for a public read', async () => {
    localStorage.setItem('prepify:signed-in', '1')
    auth.currentUser = user
    await http.get('api/recipes', { publicRead: true })
    expect(auth.authStateReady).not.toHaveBeenCalled()
    expect(token()).toBeFalsy()
  })
})
