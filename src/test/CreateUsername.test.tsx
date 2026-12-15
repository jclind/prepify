import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CreateUsername from 'src/pages/CreateUsername/CreateUsername'

const {
  getUsernameMock,
  checkAvailMock,
  setUsernameMock,
  updateProfileApiMock,
  updateDisplayNameMock,
  updatePhotoMock,
  authUser,
  toastSuccessMock,
  navigateMock,
  logoutMock,
} = vi.hoisted(() => ({
  getUsernameMock: vi.fn(),
  checkAvailMock: vi.fn(),
  setUsernameMock: vi.fn(),
  updateProfileApiMock: vi.fn(),
  updateDisplayNameMock: vi.fn(),
  updatePhotoMock: vi.fn(),
  // The signed-in account; a Google one arrives with a name and photo.
  authUser: {
    uid: 'u1',
    displayName: null as string | null,
    photoURL: null as string | null,
    reload: vi.fn(),
  },
  toastSuccessMock: vi.fn(),
  navigateMock: vi.fn(),
  logoutMock: vi.fn(),
}))

vi.mock('src/api/auth', () => ({
  default: {
    getUsername: getUsernameMock,
    checkUsernameAvailability: checkAvailMock,
    setUsername: setUsernameMock,
    updateProfile: updateProfileApiMock,
    updateDisplayName: updateDisplayNameMock,
    updatePhoto: updatePhotoMock,
  },
}))
vi.mock('react-hot-toast', () => ({
  default: { success: toastSuccessMock, error: vi.fn() },
}))
vi.mock('react-router-dom', async orig => ({
  ...(await orig<typeof import('react-router-dom')>()),
  useNavigate: () => navigateMock,
}))
vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({
    user: authUser,
    authLoading: false,
    logout: logoutMock,
  }),
}))

const renderOnboarding = (from?: string) =>
  render(
    <MemoryRouter
      initialEntries={[
        { pathname: '/create-username', state: { from: { pathname: from } } },
      ]}
    >
      <CreateUsername />
    </MemoryRouter>
  )

// Type a valid username and wait for the availability check to enable Continue.
const pickAvailableUsername = async (name = 'validuser') => {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: name } })
  const cont = screen.getByRole('button', { name: /continue/i })
  await waitFor(() => expect(cont).toBeEnabled(), { timeout: 2500 })
  return cont
}

beforeEach(() => {
  vi.clearAllMocks()
  getUsernameMock.mockResolvedValue(null) // brand-new user -> show the form
  checkAvailMock.mockResolvedValue(true)
  setUsernameMock.mockResolvedValue(undefined)
  updateProfileApiMock.mockResolvedValue(undefined)
  updateDisplayNameMock.mockResolvedValue(undefined)
  updatePhotoMock.mockResolvedValue(undefined)
  authUser.displayName = null
  authUser.photoURL = null
  authUser.reload.mockResolvedValue(undefined)
})

describe('CreateUsername (onboarding)', () => {
  it('disables Continue until a username is available', async () => {
    renderOnboarding()
    await screen.findByText('Finish your profile')
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
    await pickAvailableUsername()
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled()
  })

  it('saves username + the optional details that were filled in', async () => {
    renderOnboarding()
    await screen.findByText('Finish your profile')
    const cont = await pickAvailableUsername()
    fireEvent.change(screen.getByLabelText('Display name'), {
      target: { value: 'John Smith' },
    })
    fireEvent.change(screen.getByLabelText('Location'), {
      target: { value: 'Toronto' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('Tell others a little about yourself'),
      { target: { value: 'I cook.' } }
    )
    fireEvent.click(cont)

    await waitFor(() =>
      expect(setUsernameMock).toHaveBeenCalledWith('validuser', { keepPhoto: false })
    )
    expect(updateDisplayNameMock).toHaveBeenCalledWith('John Smith')
    expect(updateProfileApiMock).toHaveBeenCalledWith({
      bio: 'I cook.',
      location: 'Toronto',
    })
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/', { replace: true }))
    expect(toastSuccessMock).toHaveBeenCalled()
  })

  it('goes on to the page the user was headed for', async () => {
    renderOnboarding('/recipes/1')
    await screen.findByText('Finish your profile')
    fireEvent.click(await pickAvailableUsername())
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/recipes/1', { replace: true })
    )
  })

  it('skips the optional saves when those fields are left blank', async () => {
    renderOnboarding()
    await screen.findByText('Finish your profile')
    const cont = await pickAvailableUsername()
    fireEvent.click(cont)

    await waitFor(() =>
      expect(setUsernameMock).toHaveBeenCalledWith('validuser', { keepPhoto: false })
    )
    expect(updateDisplayNameMock).not.toHaveBeenCalled()
    expect(updateProfileApiMock).not.toHaveBeenCalled()
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/', { replace: true }))
  })

  it('shows no photo row for an account without a photo', async () => {
    renderOnboarding()
    await screen.findByText('Finish your profile')
    expect(screen.queryByText('Profile photo')).not.toBeInTheDocument()
  })

  // A Google account arrives with a name and photo. Nothing of it goes public
  // unless the user leaves it in place on this page.
  describe('a Google account', () => {
    const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/abc=s96-c'
    beforeEach(() => {
      authUser.displayName = 'Jane Cook'
      authUser.photoURL = GOOGLE_PHOTO
    })

    it('shows the Google name and photo, and publishes both when left in place', async () => {
      renderOnboarding()
      await screen.findByText('Finish your profile')
      expect(screen.getByLabelText('Display name')).toHaveValue('Jane Cook')
      expect(document.querySelector('.signup-photo img'))
        .toHaveAttribute('src', GOOGLE_PHOTO)
      fireEvent.click(await pickAvailableUsername())

      await waitFor(() => expect(navigateMock).toHaveBeenCalled())
      expect(setUsernameMock).toHaveBeenCalledWith('validuser', { keepPhoto: true })
      expect(updateDisplayNameMock).toHaveBeenCalledWith('Jane Cook')
      expect(updatePhotoMock).not.toHaveBeenCalled()
    })

    it('publishes neither when the user clears the name and removes the photo', async () => {
      renderOnboarding()
      await screen.findByText('Finish your profile')
      fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '' } })
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
      expect(document.querySelector('.signup-photo img'))
        .toBeNull()
      fireEvent.click(await pickAvailableUsername())

      await waitFor(() => expect(navigateMock).toHaveBeenCalled())
      expect(setUsernameMock).toHaveBeenCalledWith('validuser', { keepPhoto: false })
      // Both are removed from the account too, so Settings matches this page.
      expect(updateDisplayNameMock).toHaveBeenCalledWith('')
      expect(updatePhotoMock).toHaveBeenCalledWith('')
    })

    it('can bring the photo back after removing it', async () => {
      renderOnboarding()
      await screen.findByText('Finish your profile')
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      fireEvent.click(await pickAvailableUsername())

      await waitFor(() => expect(navigateMock).toHaveBeenCalled())
      expect(setUsernameMock).toHaveBeenCalledWith('validuser', { keepPhoto: true })
      expect(updatePhotoMock).not.toHaveBeenCalled()
    })

    // A removed photo is gone from the account once updatePhoto ran, so after a
    // later step fails the page must not offer an Undo that can't restore it.
    it('drops the photo row after a failed save that already removed the photo', async () => {
      updateDisplayNameMock.mockRejectedValue(new Error('blocked'))
      authUser.reload.mockImplementation(async () => {
        if (updatePhotoMock.mock.calls.length) authUser.photoURL = null
      })
      renderOnboarding()
      await screen.findByText('Finish your profile')
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
      fireEvent.click(await pickAvailableUsername())

      await waitFor(() => expect(document.querySelector('.error')).not.toBeNull())
      expect(updatePhotoMock).toHaveBeenCalledWith('')
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('publishes the edited name, not the Google one', async () => {
      renderOnboarding()
      await screen.findByText('Finish your profile')
      fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'JC' } })
      fireEvent.click(await pickAvailableUsername())

      await waitFor(() => expect(navigateMock).toHaveBeenCalled())
      expect(updateDisplayNameMock).toHaveBeenCalledWith('JC')
    })
  })

  it('keeps Continue disabled when the username is taken', async () => {
    checkAvailMock.mockResolvedValue(false)
    renderOnboarding()
    await screen.findByText('Finish your profile')
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: 'takenname' },
    })
    await waitFor(() => expect(checkAvailMock).toHaveBeenCalled(), {
      timeout: 2500,
    })
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
    expect(setUsernameMock).not.toHaveBeenCalled()
  })

  it('surfaces the server reason inline and re-enables Continue when the save is rejected', async () => {
    // Axios-shaped 422 — e.g. the server's moderation block on the username.
    setUsernameMock.mockRejectedValue(
      Object.assign(new Error('Request failed with status code 422'), {
        isAxiosError: true,
        response: { status: 422, data: { error: 'Username was blocked' } },
      })
    )
    renderOnboarding()
    await screen.findByText('Finish your profile')
    const cont = await pickAvailableUsername()
    fireEvent.click(cont)

    // getApiErrorMessage prefers the server's reason over the generic axios text.
    await screen.findByText('Username was blocked')
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled()
    expect(navigateMock).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  // Escape hatch: a signed-in user without a username must be able to get out
  // rather than getting stuck on this page (the auth signout is the way out).
  it('logs the user out via the cancel/escape hatch', async () => {
    renderOnboarding()
    await screen.findByText('Finish your profile')
    fireEvent.click(screen.getByRole('button', { name: /cancel and log out/i }))
    expect(logoutMock).toHaveBeenCalledTimes(1)
  })
})
