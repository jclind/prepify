import React from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Recipes from 'src/pages/Recipes/Recipes'
import RecipeAPI from 'src/api/recipes'

vi.mock('src/api/recipes', () => ({
  default: {
    getAllRecipes: vi.fn(),
    searchAutoCompleteRecipes: vi.fn().mockResolvedValue([]),
    // RecipeCard's save button queries this; it stays disabled in tests (no
    // signed-in uid), but provide it so the mocked module is complete.
    getSavedRecipeIds: vi.fn().mockResolvedValue([]),
    // The filter drawer queries this to hide cuisines with no recipes.
    getRecipeFacets: vi
      .fn()
      .mockResolvedValue({ cuisines: [], diets: [], mealTypes: [] }),
  },
}))

// The page reads its filters from the URL, so the initial fetch fires without
// any filter component. Stub the search input (autocomplete makes its own request).
vi.mock('src/Components/SearchRecipesInput/SearchRecipesInput', () => ({
  default: () => null,
}))

const makeRecipe = (id: string) => ({
  _id: id,
  title: `Recipe ${id}`,
  recipeImage: `https://example.com/${id}.jpg`,
  servingPrice: 100,
  servings: 2,
  totalTime: 20,
  rating: { rateValue: 0, rateCount: 0 },
  prepTime: 10,
  cookTime: 10,
  fridgeLife: 3,
  freezerLife: 14,
  description: 'desc',
  ingredients: [],
  instructions: [],
  nutritionData: null,
  authorUsername: 'user',
  createdAt: '2024-01-01',
  editedAt: null,
  cuisine: '',
  mealTypes: [],
  nutritionLabels: null,
  views: 0,
  numTimesSaved: 0,
  numTimesMade: 0,
})

const mockGetAllRecipes = RecipeAPI.getAllRecipes as ReturnType<typeof vi.fn>

const createTestQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

const renderRecipes = (initialEntry = '/') =>
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <HelmetProvider>
          <Recipes />
        </HelmetProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )

describe('Recipes (Browse) page', () => {
  beforeEach(() => {
    mockGetAllRecipes.mockReset()
  })

  it('hands the filters to the recipe you open', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('r1')],
      total_results: 1,
    })
    const Where = () => {
      const { pathname, state } = useLocation()
      return <p data-testid='where'>{JSON.stringify({ pathname, state })}</p>
    }
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/recipes?cuisine=Italian']}>
          <HelmetProvider>
            <Recipes />
            <Where />
          </HelmetProvider>
        </MemoryRouter>
      </QueryClientProvider>
    )
    await userEvent.click(await screen.findByRole('link', { name: /Recipe r1/ }))
    expect(screen.getByTestId('where')).toHaveTextContent(
      JSON.stringify({
        pathname: '/recipes/r1',
        state: { recipesSearch: '?cuisine=Italian' },
      })
    )
  })

  it('says how many recipes match', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('r1')],
      total_results: 18,
    })
    renderRecipes('/recipes')
    expect(await screen.findByText('18 recipes')).toBeInTheDocument()
  })

  it('says so when none match, for screen readers too', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    renderRecipes('/recipes')
    await screen.findByText('No recipes found')
    expect(screen.getByRole('status')).toHaveTextContent('0 recipes')
  })

  it('counts one recipe as "1 recipe"', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('r1')],
      total_results: 1,
    })
    renderRecipes('/recipes')
    expect(await screen.findByText('1 recipe')).toBeInTheDocument()
  })

  it('"Browse all recipes" navigates to a bare /recipes and refetches unfiltered', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    renderRecipes('/recipes?q=zzz-nope&dietTags=vegan')
    await screen.findByText('No recipes found')
    mockGetAllRecipes.mockClear()
    await userEvent.click(
      screen.getByRole('button', { name: /browse all recipes/i })
    )
    await waitFor(() => expect(mockGetAllRecipes).toHaveBeenCalled())
    const arg = mockGetAllRecipes.mock.calls.at(-1)?.[0]
    expect(arg.query).toBe('')
    expect(arg.diets).toEqual([])
  })

  it('Try again after a failed "Load more" retries that page, not page 0', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes
      .mockResolvedValueOnce({ recipeList: [makeRecipe('1')], total_results: 2 })
      .mockRejectedValueOnce(new Error('page 1 failed'))
      .mockResolvedValueOnce({ recipeList: [makeRecipe('2')], total_results: 2 })
    renderRecipes()
    await user.click(await screen.findByText('Load more recipes'))
    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Recipe 2')).toBeInTheDocument()
    expect(screen.getByText('Recipe 1')).toBeInTheDocument()
    expect(mockGetAllRecipes.mock.calls.map(([args]) => args.page)).toEqual([0, 1, 1])
  })

  it('clicking "Load More" appends results rather than replacing them', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes
      .mockResolvedValueOnce({
        recipeList: [makeRecipe('1')],
        total_results: 6,
      })
      .mockResolvedValueOnce({
        recipeList: [makeRecipe('2')],
        total_results: 6,
      })

    renderRecipes()
    await screen.findByText('Load more recipes')
    await user.click(screen.getByText('Load more recipes'))

    await screen.findByText('Recipe 2')
    expect(screen.getByText('Recipe 1')).toBeInTheDocument()
  })

  it('changing the sort filter resets the list and fetches from page 0', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('1')],
      total_results: 1,
    })

    renderRecipes()
    await screen.findByText('Recipe 1')

    mockGetAllRecipes.mockClear()
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('A')],
      total_results: 1,
    })

    // Open the Sort menu and pick a different option.
    await user.click(screen.getByRole('button', { name: /Sort:/ }))
    await user.click(screen.getByRole('button', { name: 'Newest' }))

    await waitFor(() =>
      expect(mockGetAllRecipes).toHaveBeenCalledWith(
        expect.objectContaining({ page: 0, order: 'new' })
      )
    )
    await screen.findByText('Recipe A')
    expect(screen.queryByText('Recipe 1')).toBeNull()
  })

  it('keeps the old results, marked busy, until a new sort answers', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes.mockResolvedValue({ recipeList: [makeRecipe('1')], total_results: 2 })
    renderRecipes()
    await screen.findByText('Recipe 1')

    let answer: (page: unknown) => void = () => {}
    mockGetAllRecipes.mockReturnValue(new Promise(resolve => (answer = resolve)))
    await user.click(screen.getByRole('button', { name: /Sort:/ }))
    await user.click(screen.getByRole('button', { name: 'Newest' }))
    expect(screen.getByText('Recipe 1').closest('.recipes-grid')).toHaveAttribute('aria-busy', 'true')
    // No "Load more" for results that are on their way out.
    expect(document.querySelector('.load-more-btn')).toBeNull()

    answer({ recipeList: [makeRecipe('A')], total_results: 1 })
    const fresh = await screen.findByText('Recipe A')
    expect(fresh.closest('.recipes-grid')).not.toHaveAttribute('aria-busy')
    expect(screen.queryByText('Recipe 1')).toBeNull()
  })

  it('Back and Forward move the filters along with the URL', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('1')],
      total_results: 1,
    })
    const HistoryButtons = () => {
      const navigate = useNavigate()
      return (
        <>
          <button onClick={() => navigate(-1)}>Go back</button>
          <button onClick={() => navigate(1)}>Go forward</button>
        </>
      )
    }
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/recipes?cuisine=Italian']}>
          <HelmetProvider>
            <Recipes />
            <HistoryButtons />
          </HelmetProvider>
        </MemoryRouter>
      </QueryClientProvider>
    )
    const lastCall = () => mockGetAllRecipes.mock.lastCall?.[0]
    await screen.findByText('Recipe 1')

    await user.click(screen.getByRole('button', { name: /^Italian/ }))
    await waitFor(() => expect(lastCall()).toMatchObject({ cuisine: '' }))
    expect(screen.queryByRole('button', { name: /^Italian/ })).toBeNull()

    await user.click(screen.getByText('Go back'))
    expect(await screen.findByRole('button', { name: /^Italian/ })).toBeInTheDocument()

    await user.click(screen.getByText('Go forward'))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Italian/ })).toBeNull()
    )
  })

  it('the price and time buttons filter the list, one of each at a time', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes.mockResolvedValue({ recipeList: [makeRecipe('1')], total_results: 1 })
    renderRecipes('/recipes?cuisine=Italian')
    const lastCall = () => mockGetAllRecipes.mock.lastCall?.[0]
    const button = (name: string) => screen.getByRole('button', { name })

    await user.click(button('Under $3'))
    await user.click(button('30 min or less'))
    await waitFor(() =>
      expect(lastCall()).toMatchObject({ priceUnder: 300, maxTime: 30, cuisine: 'Italian' })
    )
    expect(button('Under $3')).toHaveAttribute('aria-pressed', 'true')

    await user.click(button('Under $2'))
    await waitFor(() => expect(lastCall()).toMatchObject({ priceUnder: 200, maxTime: 30 }))
    expect(button('Under $3')).toHaveAttribute('aria-pressed', 'false')

    await user.click(button('Under $2'))
    await waitFor(() => expect(lastCall()).toMatchObject({ priceUnder: null, maxTime: 30 }))
  })

  it('shows a limit from a shared link that has no button of its own', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    renderRecipes('/recipes?priceUnder=250&maxTime=abc')
    expect(await screen.findByRole('button', { name: 'Under $2.50' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    // Nothing matched, and the way out clears the limit too.
    await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
    await waitFor(() =>
      expect(mockGetAllRecipes.mock.lastCall?.[0]).toMatchObject({ priceUnder: null, maxTime: null })
    )
  })
})
