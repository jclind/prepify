import React, { FC } from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import AchievementsToast from 'src/Components/AchievementsToast/AchievementsToast'
import ReviewComposer from 'src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/ReviewComposer'
import { useSaveRecipe } from 'src/hooks/useSaveRecipe'
import GamificationAPI from 'src/api/gamification'

// An unlock is announced where it's earned, not on the next visit to the Account
// page. Runs the real save hook and review composer against a mocked API.

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))
vi.mock('src/api/gamification', () => ({
  default: { getGamification: vi.fn(), acknowledgeAchievements: vi.fn() },
}))
vi.mock('src/api/recipes', () => ({
  default: {
    getSavedRecipeIds: vi.fn().mockResolvedValue([]),
    saveRecipe: vi.fn().mockResolvedValue({}),
    unsaveRecipe: vi.fn().mockResolvedValue({}),
    newReview: vi.fn().mockResolvedValue({}),
    checkIfReviewed: vi.fn().mockResolvedValue(null),
  },
}))
vi.mock('src/api/auth', () => ({
  default: {
    getUID: () => 'u1',
    getUsername: vi.fn().mockResolvedValue('jane'),
    getAccountStatus: vi
      .fn()
      .mockResolvedValue({ status: 'active', statusReason: null }),
  },
}))
vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1', photoURL: null }, authLoading: false }),
}))

const getGamification = GamificationAPI.getGamification as ReturnType<typeof vi.fn>
const acknowledge = GamificationAPI.acknowledgeAchievements as ReturnType<typeof vi.fn>

const answer = (newlyUnlocked: string[]) => ({
  level: 1,
  rank: 'New Cook',
  xp: 5,
  xpNext: 100,
  pct: 5,
  totalXp: 5,
  achievements: [
    { id: 'first_save', name: 'First Save', description: '', earned: true },
    { id: 'first_review', name: 'First Review', description: '', earned: true },
  ],
  earned: newlyUnlocked,
  newlyUnlocked,
})

const SaveButton: FC = () => {
  const { isSaved, isLoading, toggle } = useSaveRecipe('r1')
  return (
    <button disabled={isLoading} onClick={() => void toggle()}>
      {isSaved ? 'Unsave' : 'Save'}
    </button>
  )
}

const renderPage = (page: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AchievementsToast />
      {page}
    </QueryClientProvider>
  )

describe('achievement toasts away from the Account page', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear()
    getGamification.mockReset()
    acknowledge.mockReset()
    acknowledge.mockResolvedValue(undefined)
  })

  it('asks for nothing until the user does something that can earn one', async () => {
    renderPage(<SaveButton />)
    await waitFor(() => expect(screen.getByText('Save')).toBeEnabled())
    expect(getGamification).not.toHaveBeenCalled()
  })

  it('announces First Save after a save, and acknowledges it', async () => {
    const user = userEvent.setup()
    getGamification.mockResolvedValue(answer(['first_save']))
    renderPage(<SaveButton />)
    await waitFor(() => expect(screen.getByText('Save')).toBeEnabled())
    await user.click(screen.getByText('Save'))
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Achievement unlocked: First Save!',
        expect.anything()
      )
    )
    expect(acknowledge).toHaveBeenCalledWith(['first_save'])
  })

  it('announces First Review after a written review', async () => {
    const user = userEvent.setup()
    getGamification.mockResolvedValue(answer(['first_review']))
    renderPage(<ReviewComposer recipeId='r1' />)
    await user.type(
      screen.getByLabelText('Write a review'),
      'Made this twice this week.'
    )
    await user.click(screen.getByText('Share your review'))
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Achievement unlocked: First Review!',
        expect.anything()
      )
    )
  })

  it('announces an unlock once when a second action beats the acknowledgement', async () => {
    const user = userEvent.setup()
    acknowledge.mockReturnValue(new Promise(() => {}))
    getGamification.mockResolvedValueOnce(answer(['first_save']))
    getGamification.mockResolvedValueOnce(answer(['first_save', 'first_review']))
    renderPage(
      <>
        <SaveButton />
        <ReviewComposer recipeId='r1' />
      </>
    )
    await waitFor(() => expect(screen.getByText('Save')).toBeEnabled())
    await user.click(screen.getByText('Save'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    await user.type(
      screen.getByLabelText('Write a review'),
      'Made this twice this week.'
    )
    await user.click(screen.getByText('Share your review'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2))
    expect(toast.success).toHaveBeenLastCalledWith(
      'Achievement unlocked: First Review!',
        expect.anything()
    )
  })
})
