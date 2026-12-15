import React from 'react'
import { vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import UserRatings from 'src/pages/Account/UserRatings/UserRatings'
import RecipeAPI from 'src/api/recipes'

vi.mock('src/api/recipes', () => ({
  default: { getSingleUserReviews: vi.fn() },
}))

const mockGetReviews = RecipeAPI.getSingleUserReviews as ReturnType<typeof vi.fn>
const daysAgo = (n: number) => Date.now() - n * 24 * 60 * 60 * 1000

const row = (fields: object) => ({
  _id: 'r1',
  username: 'jane',
  recipeId: 'recipe-1',
  recipeTitle: 'Pasta',
  recipeImage: 'https://img.test/pasta.png',
  rating: null,
  ratingLastUpdated: '',
  reviewCreatedAt: '',
  reviewLastUpdated: '',
  reviewText: '',
  ...fields,
})

const renderRatings = async (review: object) => {
  mockGetReviews.mockResolvedValue({ reviews: [review], totalCount: 1 })
  const { container } = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <UserRatings />
      </MemoryRouter>
    </QueryClientProvider>
  )
  await screen.findByText('Pasta')
  return {
    stars: container.querySelector('.sr-sub'),
    date: container.querySelector('.sr-date')?.textContent,
  }
}

describe('Account ratings tab', () => {
  it('a review with no rating shows no stars and the review date', async () => {
    const { stars, date } = await renderRatings(
      row({
        reviewText: 'Good',
        reviewCreatedAt: daysAgo(5),
        reviewLastUpdated: daysAgo(3),
      })
    )
    expect(stars).toBeNull()
    expect(date).toBe('3 days ago')
  })

  it('leaves the date out when there is none', async () => {
    const { date } = await renderRatings(row({ reviewText: 'Good' }))
    expect(date).toBe('')
  })

  it('a rating still shows its stars and its own date', async () => {
    const { stars, date } = await renderRatings(
      row({
        rating: 4,
        ratingLastUpdated: new Date(daysAgo(2)).toISOString(),
        reviewText: 'Good',
        reviewLastUpdated: daysAgo(6),
      })
    )
    expect(stars).toHaveTextContent('4.0')
    expect(date).toBe('2 days ago')
  })
})
