import React from 'react'
import { vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import AddRecipe from 'src/pages/AddRecipe/AddRecipe'

vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'test-uid' } }),
}))
vi.mock('src/api/drafts', () => ({
  default: { getDrafts: vi.fn().mockResolvedValue([]), listDrafts: vi.fn().mockResolvedValue([]) },
  DRAFT_LIMIT_CODE: 'DRAFT_LIMIT',
}))
vi.mock('react-top-loading-bar', () => ({ default: () => null }))

it('names every box on the form, each one differently', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <HelmetProvider>
          <AddRecipe />
        </HelmetProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
  const names = [
    'Title',
    'Description',
    'Servings',
    'Prep hours',
    'Prep minutes',
    'Cook hours',
    'Cook minutes',
    'Add an ingredient',
    'Add a step',
    'Cuisine',
    'Meal type',
    'Diet',
  ]
  names.forEach(name => expect(screen.getByLabelText(name, { selector: 'input,textarea' })).toBeVisible())
  const boxes = [...document.querySelectorAll('input:not([type=file]):not([type=hidden]), textarea')]
  expect(boxes).toHaveLength(names.length)
  // Only the three a recipe can go without say so.
  expect(screen.getAllByText('Optional')).toHaveLength(3)
})
