import React from 'react'
import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import ProfileSection from 'src/pages/Settings/sections/ProfileSection'
import AuthAPI from 'src/api/auth'
import { useAuth } from 'src/context/AuthContext'

// The interesting logic in the Profile section is the save split: account fields
// (Firebase + username) and profile fields (bio/location) live in separate
// stores and must be written independently, so editing one never touches the
// other. These tests pin that routing down.

// jsdom can't decode or draw a photo.
const cleaned = new File(['cleaned'], 'me.jpg', { type: 'image/jpeg' })
vi.mock('src/util/preparePhoto', () => ({ preparePhoto: async () => cleaned }))

vi.mock('src/api/auth', () => ({
  default: {
    getUID: vi.fn().mockReturnValue('u1'),
    getUsername: vi.fn().mockResolvedValue('johndoe'),
    getProfile: vi
      .fn()
      .mockResolvedValue({ bio: 'old bio', location: 'Portland' }),
    updateProfile: vi.fn().mockResolvedValue(undefined),
    checkUsernameAvailability: vi.fn().mockResolvedValue(true),
  },
}))

vi.mock('src/context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}))

const mockUseAuth = useAuth as ReturnType<typeof vi.fn>
const mockGetProfile = AuthAPI.getProfile as ReturnType<typeof vi.fn>
const mockUpdateProfile = AuthAPI.updateProfile as ReturnType<typeof vi.fn>
const mockCheckAvailability =
  AuthAPI.checkUsernameAvailability as ReturnType<typeof vi.fn>
const mockUpdateProfileData = vi.fn().mockResolvedValue(undefined)
const mockToastError = toast.error as ReturnType<typeof vi.fn>

const createTestQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

const renderProfile = () =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ProfileSection />
    </QueryClientProvider>
  )

describe('Profile settings — save routing', () => {
  beforeEach(() => {
    mockUpdateProfileData.mockClear()
    mockUpdateProfile.mockClear()
    mockGetProfile.mockResolvedValue({ bio: 'old bio', location: 'Portland' })
    mockUseAuth.mockReturnValue({
      user: {
        displayName: 'John',
        photoURL: '',
        email: 'john@example.com',
        uid: 'u1',
      },
      updateProfileData: mockUpdateProfileData,
    })
  })

  it('a bio-only change calls updateProfile and not updateProfileData', async () => {
    renderProfile()
    const bioField = await screen.findByDisplayValue('old bio')
    fireEvent.change(bioField, { target: { value: 'new bio' } })
    fireEvent.click(screen.getByText('Save changes'))

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        bio: 'new bio',
        location: 'Portland',
      })
    )
    expect(mockUpdateProfileData).not.toHaveBeenCalled()
  })

  it('an account-field change calls updateProfileData and not updateProfile', async () => {
    renderProfile()
    const nameField = await screen.findByDisplayValue('John')
    fireEvent.change(nameField, { target: { value: 'Jane' } })
    fireEvent.click(screen.getByText('Save changes'))

    await waitFor(() => expect(mockUpdateProfileData).toHaveBeenCalled())
    expect(mockUpdateProfile).not.toHaveBeenCalled()
  })

  it('writes both stores when account and profile fields both change', async () => {
    renderProfile()
    const nameField = await screen.findByDisplayValue('John')
    const bioField = await screen.findByDisplayValue('old bio')
    fireEvent.change(nameField, { target: { value: 'Jane' } })
    fireEvent.change(bioField, { target: { value: 'new bio' } })
    fireEvent.click(screen.getByText('Save changes'))

    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalled())
    expect(mockUpdateProfileData).toHaveBeenCalled()
  })

  it('saves a bio-only change even when the display name is empty', async () => {
    // Identity validation should only gate the account write. An account with no
    // Firebase display name must still be able to edit its bio.
    mockUseAuth.mockReturnValue({
      user: { displayName: '', photoURL: '', email: 'john@example.com', uid: 'u1' },
      updateProfileData: mockUpdateProfileData,
    })
    renderProfile()
    const bioField = await screen.findByDisplayValue('old bio')
    fireEvent.change(bioField, { target: { value: 'new bio' } })
    fireEvent.click(screen.getByText('Save changes'))

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        bio: 'new bio',
        location: 'Portland',
      })
    )
    expect(mockUpdateProfileData).not.toHaveBeenCalled()
  })
})

describe('Profile settings — username availability', () => {
  beforeEach(() => {
    mockCheckAvailability.mockReset().mockResolvedValue(true)
    mockUpdateProfileData.mockClear()
    mockToastError.mockClear()
    mockUseAuth.mockReturnValue({
      user: { displayName: 'John', photoURL: '', email: 'j@x.com', uid: 'u1' },
      updateProfileData: mockUpdateProfileData,
    })
  })

  it('lets a username change case only', async () => {
    // The availability check ignores case, so it would call this one taken.
    mockCheckAvailability.mockResolvedValue(false)
    renderProfile()
    await screen.findByDisplayValue('johndoe')
    fireEvent.change(screen.getByLabelText(/Username/), {
      target: { value: 'JohnDoe' },
    })
    await new Promise(r => setTimeout(r, 600))
    expect(screen.queryByText(/already taken/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() =>
      expect(mockUpdateProfileData).toHaveBeenCalledWith({ username: 'JohnDoe' })
    )
  })
})

describe('Profile settings — save failures', () => {
  beforeEach(() => {
    mockCheckAvailability.mockReset().mockResolvedValue(true)
    mockUpdateProfileData.mockReset()
    mockUpdateProfile.mockClear()
    mockToastError.mockClear()
    mockUseAuth.mockReturnValue({
      user: { displayName: 'John', photoURL: '', email: 'j@x.com', uid: 'u1' },
      updateProfileData: mockUpdateProfileData,
    })
  })

  it('skips the profile write when the account write fails (account-first)', async () => {
    mockUpdateProfileData.mockRejectedValueOnce(new Error('boom'))
    renderProfile()
    const nameField = await screen.findByDisplayValue('John')
    const bioField = await screen.findByDisplayValue('old bio')
    fireEvent.change(nameField, { target: { value: 'Jane' } })
    fireEvent.change(bioField, { target: { value: 'new bio' } })
    fireEvent.click(screen.getByText('Save changes'))

    await waitFor(() => expect(mockUpdateProfileData).toHaveBeenCalled())
    expect(mockUpdateProfile).not.toHaveBeenCalled()
  })

  const changeNameUsernameAndBio = async () => {
    renderProfile()
    fireEvent.change(await screen.findByDisplayValue('johndoe'), {
      target: { value: 'janedoe' },
    })
    fireEvent.change(screen.getByDisplayValue('John'), { target: { value: 'Jane' } })
    fireEvent.change(await screen.findByDisplayValue('old bio'), {
      target: { value: 'new bio' },
    })
    fireEvent.click(screen.getByText('Save changes'))
  }

  it('says which fields saved before the one that failed', async () => {
    mockUpdateProfileData
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('That name is not allowed.'))
    await changeNameUsernameAndBio()

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith(
        'That name is not allowed. Your username was saved.'
      )
    )
    expect(mockUpdateProfile).not.toHaveBeenCalled()
  })

  it('keeps an unsaved bio when the save fails before it', async () => {
    // Another tab has changed a privacy setting, so a refetch would differ and
    // put the old bio back.
    mockUpdateProfileData.mockImplementationOnce(async () => {
      mockGetProfile.mockResolvedValue({
        bio: 'old bio',
        location: 'Portland',
        isPublic: false,
      })
      throw new Error('boom')
    })
    await changeNameUsernameAndBio()
    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith('boom'))

    await new Promise(r => setTimeout(r, 50))
    expect(screen.getByDisplayValue('new bio')).toBeInTheDocument()
  })

  it('does not upload the photo again when a later field failed', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:photo')
    mockUpdateProfileData
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('boom'))
    renderProfile()
    await screen.findByDisplayValue('old bio')
    const photo = new File(['x'], 'me.png', { type: 'image/png' })
    fireEvent.change(document.querySelector('#settings-avatar-input')!, {
      target: { files: [photo] },
    })
    fireEvent.change(screen.getByDisplayValue('John'), { target: { value: 'Jane' } })
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith('boom. Your photo was saved.')
    )

    mockUpdateProfileData.mockResolvedValue(undefined)
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(mockUpdateProfileData).toHaveBeenCalledTimes(3))
    expect(mockUpdateProfileData.mock.calls).toEqual([
      [{ imgFile: cleaned }],
      [{ displayName: 'Jane' }],
      [{ displayName: 'Jane' }],
    ])
  })
})

describe('Profile settings — text typed around a load', () => {
  beforeEach(() => {
    mockUpdateProfile.mockClear()
    mockUpdateProfileData.mockReset().mockResolvedValue(undefined)
    mockGetProfile.mockReset().mockResolvedValue({ bio: 'old bio', location: 'Portland' })
    mockUseAuth.mockReturnValue({
      user: { displayName: 'John', photoURL: '', email: 'j@x.com', uid: 'u1' },
      updateProfileData: mockUpdateProfileData,
    })
  })

  it('takes no typing in a field until its saved value is in', async () => {
    let answer: (profile: object) => void = () => {}
    mockGetProfile.mockReturnValue(new Promise(r => (answer = r)))
    renderProfile()
    await screen.findByDisplayValue('johndoe')
    expect(screen.getByLabelText(/Bio/)).toBeDisabled()
    expect(screen.getByLabelText(/Location/)).toBeDisabled()
    expect(screen.getByLabelText(/Display name/)).toBeEnabled()

    answer({ bio: 'old bio', location: 'Portland' })
    expect(await screen.findByDisplayValue('old bio')).toBeEnabled()
    expect(screen.getByLabelText(/Location/)).toBeEnabled()
  })

  it('keeps typed text when a refetch brings a different profile', async () => {
    const client = createTestQueryClient()
    render(
      <QueryClientProvider client={client}>
        <ProfileSection />
      </QueryClientProvider>
    )
    fireEvent.change(await screen.findByDisplayValue('old bio'), {
      target: { value: 'typing this' },
    })
    mockGetProfile.mockResolvedValue({ bio: 'from my phone', location: 'Boise' })
    await client.invalidateQueries({ queryKey: ['profile', 'u1'] })

    // The untouched field follows the refetch, so the two can be told apart.
    expect(await screen.findByDisplayValue('Boise')).toBeInTheDocument()
    expect(screen.getByDisplayValue('typing this')).toBeInTheDocument()
  })

  it('has nothing left to save after saving text with a trailing space', async () => {
    mockUpdateProfile.mockImplementationOnce(async profile => {
      mockGetProfile.mockResolvedValue(profile)
    })
    renderProfile()
    fireEvent.change(await screen.findByDisplayValue('old bio'), {
      target: { value: 'new bio ' },
    })
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() =>
      expect(document.querySelector('.sr-savebar')).not.toHaveClass('show')
    )
    expect(mockUpdateProfile).toHaveBeenCalledWith({
      bio: 'new bio',
      location: 'Portland',
    })
  })

  it('says so when the profile does not load', async () => {
    mockGetProfile.mockRejectedValue(new Error('down'))
    renderProfile()
    expect(await screen.findByRole('alert')).toHaveTextContent(/load your profile/)
  })

  it('retries in place, keeping what was typed in the fields that loaded', async () => {
    mockGetProfile.mockRejectedValueOnce(new Error('down'))
    renderProfile()
    fireEvent.change(await screen.findByDisplayValue('John'), {
      target: { value: 'Jane' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByDisplayValue('old bio')).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Jane')).toBeInTheDocument()
  })

  it('saves a field that loaded while another one did not', async () => {
    mockGetProfile.mockRejectedValue(new Error('down'))
    renderProfile()
    await screen.findByRole('alert')
    fireEvent.change(screen.getByDisplayValue('John'), { target: { value: 'Jane' } })
    expect(document.querySelector('.sr-savebar')).toHaveClass('show')
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() =>
      expect(mockUpdateProfileData).toHaveBeenCalledWith({ displayName: 'Jane' })
    )
    expect(mockUpdateProfile).not.toHaveBeenCalled()
  })

  it('has nothing left to save once the save is through, even if the refetch fails', async () => {
    renderProfile()
    fireEvent.change(await screen.findByDisplayValue('old bio'), {
      target: { value: 'new bio' },
    })
    mockGetProfile.mockRejectedValue(new Error('down'))
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() =>
      expect(document.querySelector('.sr-savebar')).not.toHaveClass('show')
    )
    expect(screen.getByDisplayValue('new bio')).toBeInTheDocument()
  })

  it('keeps a saved username when an older read of it lands late', async () => {
    const client = createTestQueryClient()
    render(
      <QueryClientProvider client={client}>
        <ProfileSection />
      </QueryClientProvider>
    )
    await screen.findByDisplayValue('johndoe')
    let late: (name: string) => void = () => {}
    vi.mocked(AuthAPI.getUsername).mockReturnValueOnce(new Promise(r => (late = r)))
    void client.invalidateQueries({ queryKey: ['username', 'u1'] })

    vi.mocked(AuthAPI.getUsername).mockResolvedValueOnce('janedoe')
    fireEvent.change(screen.getByDisplayValue('johndoe'), { target: { value: 'janedoe' } })
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Profile updated.'))
    late('johndoe')
    await new Promise(r => setTimeout(r, 20))
    expect(screen.getByDisplayValue('janedoe')).toBeInTheDocument()
  })

  it('drops unsaved text when another account signs in', async () => {
    const client = createTestQueryClient()
    const page = (
      <QueryClientProvider client={client}>
        <ProfileSection />
      </QueryClientProvider>
    )
    const { rerender } = render(page)
    fireEvent.change(await screen.findByDisplayValue('John'), {
      target: { value: 'Unsaved' },
    })
    mockUseAuth.mockReturnValue({
      user: { displayName: 'Ann', photoURL: '', email: 'a@x.com', uid: 'u2' },
      updateProfileData: mockUpdateProfileData,
    })
    rerender(
      <QueryClientProvider client={client}>
        <ProfileSection />
      </QueryClientProvider>
    )
    expect(await screen.findByDisplayValue('Ann')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Unsaved')).not.toBeInTheDocument()
  })
})
