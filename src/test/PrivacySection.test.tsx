import React from 'react'
import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PrivacySection from 'src/pages/Settings/sections/PrivacySection'
import AuthAPI from 'src/api/auth'
import { useAuth } from 'src/context/AuthContext'

vi.mock('src/api/auth', () => ({
  default: {
    getUID: vi.fn(),
    getUsername: vi.fn().mockResolvedValue('johndoe'),
    getProfile: vi.fn(),
    updatePrivacy: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('src/context/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const getProfile = vi.mocked(AuthAPI.getProfile)
const saved = { bio: '', location: '', isPublic: true, hideLocation: false }
const toggle = (name: string) => screen.getByRole('switch', { name })
const saveBar = () => document.querySelector('.sr-savebar')

const signIn = (uid: string) => {
  vi.mocked(AuthAPI.getUID).mockReturnValue(uid)
  vi.mocked(useAuth).mockReturnValue({ user: { uid } } as ReturnType<typeof useAuth>)
}

const setup = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = () => (
    <QueryClientProvider client={client}>
      <PrivacySection />
    </QueryClientProvider>
  )
  const { rerender } = render(page())
  await waitFor(() => expect(toggle('Public profile')).toBeEnabled())
  return { client, rerender: () => rerender(page()) }
}

describe('Privacy settings', () => {
  beforeEach(() => {
    vi.mocked(AuthAPI.updatePrivacy).mockClear()
    getProfile.mockReset().mockResolvedValue(saved)
    signIn('u1')
  })

  it('keeps an unsaved switch when a refetch brings a different profile', async () => {
    const { client } = await setup()
    fireEvent.click(toggle('Public profile'))
    getProfile.mockResolvedValue({ ...saved, bio: 'from my phone', hideLocation: true })
    await client.invalidateQueries({ queryKey: ['profile', 'u1'] })

    // The untouched switch follows the refetch, so the two can be told apart.
    await waitFor(() => expect(toggle('Hide location')).toBeChecked())
    expect(toggle('Public profile')).not.toBeChecked()
  })

  it("never offers one account's unsaved switch to the next", async () => {
    const { rerender } = await setup()
    fireEvent.click(toggle('Public profile'))
    expect(saveBar()).toHaveClass('show')

    getProfile.mockReturnValue(new Promise(() => {}))
    signIn('u2')
    rerender()
    expect(saveBar()).not.toHaveClass('show')
    fireEvent.click(screen.getByText('Save changes'))
    expect(AuthAPI.updatePrivacy).not.toHaveBeenCalled()
  })

  it('takes no change while a save is on its way', async () => {
    vi.mocked(AuthAPI.updatePrivacy).mockReturnValueOnce(new Promise(() => {}))
    await setup()
    fireEvent.click(toggle('Public profile'))
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(toggle('Public profile')).toBeDisabled())
  })

  it('has nothing left to save once the save is through, even if the refetch fails', async () => {
    await setup()
    fireEvent.click(toggle('Hide location'))
    getProfile.mockRejectedValue(new Error('down'))
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(saveBar()).not.toHaveClass('show'))
    expect(AuthAPI.updatePrivacy).toHaveBeenCalledWith(true, true)
    expect(toggle('Hide location')).toBeChecked()
  })
})
