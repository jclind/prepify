import React from 'react'
import { vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import HomeBrowseByMeal from 'src/pages/Home/HomeBrowseByMeal'
import { browseFilters } from 'src/api/recipeReads'

vi.mock('src/api/recipes', () => ({
  default: {
    getAllRecipes: vi.fn().mockResolvedValue({ recipeList: [], total_results: 0 }),
  },
}))

it.each(['Breakfast', 'Lunch', 'Dinner'])(
  '"See all" beside %s opens the list filtered to it',
  meal => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <HomeBrowseByMeal />
        </MemoryRouter>
      </QueryClientProvider>
    )
    const link = screen.getByRole('link', {
      name: `See all ${meal.toLowerCase()} recipes`,
    })
    const { pathname, search } = new URL(link.getAttribute('href')!, 'https://x.test')
    expect(pathname).toBe('/recipes')
    expect(browseFilters(search).meals).toEqual([meal])
  }
)
