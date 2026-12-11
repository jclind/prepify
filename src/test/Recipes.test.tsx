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

  it('shows loading skeleton cards before the API resolves', async () => {
    mockGetAllRecipes.mockReturnValue(new Promise(() => {}))
    const { container } = renderRecipes()
    // Skeleton RecipeCards are delay-gated (useDelayedLoading) so a cache hit
    // can't flash them; on a pending load they appear once the delay elapses.
    await waitFor(() =>
      expect(container.querySelectorAll('.recipe-card--loading')).toHaveLength(8)
    )
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('hands the filters to the recipe you open', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('r1')],
      total_results: 1,
    })
    const Where = () => {
      const { pathname, state } = useLocation()
      return <output>{JSON.stringify({ pathname, state })}</output>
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
    expect(screen.getByRole('status')).toHaveTextContent(
      JSON.stringify({
        pathname: '/recipes/r1',
        state: { recipesSearch: '?cuisine=Italian' },
      })
    )
  })

  it('renders recipe thumbnails once the API resolves with results', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('1'), makeRecipe('2'), makeRecipe('3')],
      total_results: 3,
    })
    renderRecipes()
    await screen.findByText('Recipe 1')
    expect(screen.getByText('Recipe 2')).toBeInTheDocument()
    expect(screen.getByText('Recipe 3')).toBeInTheDocument()
  })

  it('shows an empty state when the API returns total_results: 0', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [],
      total_results: 0,
    })
    renderRecipes()
    await screen.findByText('No recipes found')
  })

  it('empty state for a search query offers "Browse all recipes" and names the query', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    renderRecipes('/recipes?q=zzz-nope')
    await screen.findByText('No recipes found')
    expect(screen.getByText(/zzz-nope/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /browse all recipes/i })
    ).toBeInTheDocument()
    // No active filters → no "Clear filters" affordance.
    expect(
      screen.queryByRole('button', { name: /clear filters/i })
    ).toBeNull()
  })

  it('empty state with active filters offers "Clear filters"', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    renderRecipes('/recipes?dietTags=vegan')
    await screen.findByText('No recipes found')
    expect(
      screen.getByRole('button', { name: /clear filters/i })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /browse all recipes/i })
    ).toBeInTheDocument()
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

  it('"Load More" button is visible when total_results > loaded count', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('1'), makeRecipe('2'), makeRecipe('3')],
      total_results: 6,
    })
    renderRecipes()
    await screen.findByText('Load more recipes')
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

  it('"Load More" button is absent when all results are already loaded', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [makeRecipe('1'), makeRecipe('2')],
      total_results: 2,
    })
    renderRecipes()
    await screen.findByText('Recipe 1')
    expect(screen.queryByText('Load more recipes')).toBeNull()
  })

  it('"Load More" is disabled while a fetch is in flight', async () => {
    const user = userEvent.setup()
    mockGetAllRecipes.mockResolvedValueOnce({
      recipeList: [makeRecipe('1')],
      total_results: 6,
    })

    let resolveNext: (v: any) => void
    mockGetAllRecipes.mockReturnValueOnce(
      new Promise(res => {
        resolveNext = res
      })
    )

    const { container } = renderRecipes()
    await screen.findByText('Load more recipes')

    await user.click(screen.getByText('Load more recipes'))

    const btn = container.querySelector('.load-more-btn') as HTMLButtonElement
    expect(btn).toBeDisabled()

    resolveNext!({
      recipeList: [makeRecipe('2')],
      total_results: 6,
    })
    await waitFor(() => expect(btn).not.toBeDisabled())
  })

  it('clicking "Load More" calls getAllRecipes with the next page number', async () => {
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

    await waitFor(() =>
      expect(mockGetAllRecipes).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1 })
      )
    )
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

  it('passes the URL query to the API as typed, hyphens and & included', async () => {
    mockGetAllRecipes.mockResolvedValue({
      recipeList: [],
      total_results: 0,
    })
    renderRecipes('/?q=gluten-free%20mac%20%26%20cheese')
    await waitFor(() =>
      expect(mockGetAllRecipes).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'gluten-free mac & cheese' })
      )
    )
  })

  it('shows an error message when getAllRecipes throws', async () => {
    mockGetAllRecipes.mockRejectedValue(new Error('network error'))
    renderRecipes()
    await screen.findByText(/something went wrong on our end/i)
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('filter drawer takes focus, traps Tab, closes on Escape and restores focus', async () => {
    mockGetAllRecipes.mockResolvedValue({ recipeList: [], total_results: 0 })
    const user = userEvent.setup()
    renderRecipes()
    const opener = screen.getByRole('button', { name: /Filters/ })
    await user.click(opener)

    const dialog = screen.getByRole('dialog', { name: 'Filters' })
    expect(dialog).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')

    // Shift+Tab from the panel wraps to the last control instead of leaving.
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(screen.getByRole('button', { name: 'Show recipes' })).toHaveFocus()
    await user.tab()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull()
    expect(opener).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
  })
})
