import React from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SingleRecipe from 'src/pages/SingleRecipe/SingleRecipe'
import RecipeAPI from 'src/api/recipes'
import AuthAPI from 'src/api/auth'

vi.mock('src/api/recipes', () => ({
  default: {
    getRecipe: vi.fn(),
    getSavedRecipes: vi.fn().mockResolvedValue({ _id: 'u1', userRecipes: [], savedRecipes: [] }),
    checkIfReviewed: vi.fn().mockResolvedValue(null),
    getReviews: vi.fn().mockResolvedValue({ reviews: [], totalCount: 0 }),
    addRating: vi.fn(),
  },
}))

vi.mock('src/api/auth', () => ({
  default: {
    getUID: vi.fn().mockReturnValue(null),
    getUsername: vi.fn().mockResolvedValue(null),
  },
}))

// Mutable so a test can switch recipes in place, the way a route change from
// one recipe link to another reuses the mounted page.
const mockParams = vi.hoisted(() => ({ recipeId: 'recipe-1' }))
vi.mock('react-router-dom', async importOriginal => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useParams: () => mockParams }
})

// Isolate from complex sub-component trees
vi.mock('src/pages/SingleRecipe/DataSections/RatingsAndReviews/RatingsAndReviews', () => ({
  default: () => <div data-testid='ratings-section' />,
}))

vi.mock('src/pages/SingleRecipe/DataSections/RecipeControls/RecipeControls', () => ({
  default: () => null,
}))

vi.mock('src/pages/SingleRecipe/Buttons/MadeRecipeBtn', () => ({
  default: () => null,
}))

vi.mock('src/Components/StarRating/StarRating', () => ({
  default: ({ rating }: any) => <div data-testid='star-rating'>{rating}</div>,
}))

const mockGetRecipe = RecipeAPI.getRecipe as ReturnType<typeof vi.fn>

const baseRecipe = {
  _id: 'recipe-1',
  title: 'Chicken Tacos',
  recipeImage: 'https://example.com/tacos.jpg',
  servingPrice: 200,
  servings: 4,
  totalTime: 30,
  rating: { rateValue: 0, rateCount: 0 },
  prepTime: 15,
  cookTime: 15,
  fridgeLife: 3,
  freezerLife: 14,
  description: 'Tasty tacos',
  ingredients: [],
  instructions: [],
  nutritionData: null,
  authorUsername: 'chef',
  createdAt: '2024-01-01',
  editedAt: null,
  cuisine: 'Mexican',
  mealTypes: ['dinner'],
  nutritionLabels: null,
  views: 10,
  numTimesSaved: 2,
  numTimesMade: 5,
}

const createTestQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

const renderSingleRecipe = (client = createTestQueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/recipes/recipe-1']}>
        <HelmetProvider>
          <SingleRecipe />
        </HelmetProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )

const ingredientRow = (id: string, quantity: number, unit: string, ingredient: string) => ({
  id,
  parsedIngredient: { quantity, minQty: quantity, maxQty: quantity, unit, ingredient, comment: null },
  ingredientData: null,
})

describe('SingleRecipe page', () => {
  beforeEach(() => {
    mockGetRecipe.mockReset()
    localStorage.clear()
    mockParams.recipeId = 'recipe-1'
  })

  it("fills in the top from the card that was clicked while the recipe loads", async () => {
    let answer: (r: unknown) => void = () => {}
    mockGetRecipe.mockReturnValue(new Promise(resolve => (answer = resolve)))
    const client = new QueryClient()
    client.setQueryData(['recipe-preview', 'recipe-1'], {
      _id: 'recipe-1',
      title: 'Chicken Tacos',
      recipeImage: baseRecipe.recipeImage,
      totalTime: 30,
      servingPrice: 200,
      rating: { rateValue: 0, rateCount: 0 },
    })
    renderSingleRecipe(client)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Chicken Tacos')
    expect(screen.getByAltText('Chicken Tacos')).toHaveAttribute('src', baseRecipe.recipeImage)
    expect(screen.getByText('30 min')).toBeInTheDocument()
    expect(screen.queryByText('Tasty tacos')).toBeNull()

    answer(baseRecipe)
    expect(await screen.findByText('Tasty tacos')).toBeInTheDocument()
  })

  it('shows a prefetched recipe whole, and still asks for it, which counts the view', async () => {
    mockGetRecipe.mockResolvedValue({ ...baseRecipe, description: 'Newer tacos' })
    const client = new QueryClient()
    client.setQueryData(['recipe-prefetch', 'recipe-1'], baseRecipe)
    renderSingleRecipe(client)
    expect(screen.getByText('Tasty tacos')).toBeInTheDocument()
    expect(await screen.findByText('Newer tacos')).toBeInTheDocument()
    expect(mockGetRecipe).toHaveBeenCalledTimes(1)
  })

  it('offers Share only for a recipe other people can open', async () => {
    mockGetRecipe.mockResolvedValue(baseRecipe)
    const { unmount } = renderSingleRecipe()
    expect(await screen.findByRole('button', { name: 'Share' })).toBeInTheDocument()
    unmount()

    mockGetRecipe.mockResolvedValue({ ...baseRecipe, status: 'pending_review' })
    renderSingleRecipe()
    expect(await screen.findByRole('heading', { level: 1, name: 'Chicken Tacos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
  })

  it('shows RecipeNotFound when the API returns null', async () => {
    mockGetRecipe.mockResolvedValue(null)
    renderSingleRecipe()
    await screen.findByText(/not found/i)
  })

  // D8 (CR-13): remember only a size the reader chose, and drop it when the
  // author changes the recipe's base servings.
  describe('remembered serving size (D8)', () => {
    const stored = () => JSON.parse(localStorage.getItem('recipeServings') || '[]')
    const servingsBox = () => screen.getByRole('textbox', { name: 'Servings' })

    it('reads a valid remembered serving size on mount and writes changes back to localStorage', async () => {
      localStorage.setItem(
        'recipeServings',
        JSON.stringify([{ recipeId: 'recipe-1', numServings: 8, baseServings: 4 }])
      )
      mockGetRecipe.mockResolvedValue(baseRecipe)
      const user = userEvent.setup()
      renderSingleRecipe()

      await screen.findByText('Chicken Tacos')
      await waitFor(() => expect(servingsBox()).toHaveValue('8'))

      await user.click(screen.getByRole('button', { name: 'Increase servings' }))
      await waitFor(() => {
        expect(stored()).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ recipeId: 'recipe-1', numServings: 9, baseServings: 4 }),
          ])
        )
      })
    })

    it('ignores a remembered size once the author changes the base servings', async () => {
      localStorage.setItem(
        'recipeServings',
        JSON.stringify([{ recipeId: 'recipe-1', numServings: 8, baseServings: 2 }])
      )
      mockGetRecipe.mockResolvedValue(baseRecipe)
      renderSingleRecipe()
      await screen.findByText('Chicken Tacos')
      await waitFor(() => expect(servingsBox()).toHaveValue('4'))
    })

    it('ignores a size saved by the old code, which recorded no base', async () => {
      localStorage.setItem(
        'recipeServings',
        JSON.stringify([{ recipeId: 'recipe-1', numServings: 8 }])
      )
      mockGetRecipe.mockResolvedValue(baseRecipe)
      renderSingleRecipe()
      await screen.findByText('Chicken Tacos')
      await waitFor(() => expect(servingsBox()).toHaveValue('4'))
    })

    it('forgets the size when the reader steps back to the base', async () => {
      mockGetRecipe.mockResolvedValue(baseRecipe)
      const user = userEvent.setup()
      renderSingleRecipe()
      await screen.findByText('Chicken Tacos')

      await user.click(screen.getByRole('button', { name: 'Increase servings' }))
      await waitFor(() => expect(stored()).toHaveLength(1))
      await user.click(screen.getByRole('button', { name: 'Decrease servings' }))
      await waitFor(() => expect(stored()).toEqual([]))
    })
  })

  it('shows the new recipe\'s ingredients after navigating between recipes with equal servings', async () => {
    // The scaled list used to live in state and only recompute when the serving
    // count changed. Two recipes with the same servings left the first recipe's
    // ingredients on the second recipe's page.
    const tacos = {
      ...baseRecipe,
      ingredients: [ingredientRow('t1', 1, 'lb', 'chicken thighs')],
    }
    const pancakes = {
      ...baseRecipe,
      _id: 'recipe-2',
      title: 'Pancakes',
      ingredients: [ingredientRow('p1', 2, 'cups', 'flour')],
    }
    mockGetRecipe.mockImplementation(async (id: string) =>
      id === 'recipe-2' ? pancakes : tacos
    )
    const client = createTestQueryClient()
    const { rerender } = renderSingleRecipe(client)
    await screen.findByText('chicken thighs')

    mockParams.recipeId = 'recipe-2'
    rerender(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/recipes/recipe-2']}>
          <HelmetProvider>
            <SingleRecipe />
          </HelmetProvider>
        </MemoryRouter>
      </QueryClientProvider>
    )

    await screen.findByText('Pancakes')
    expect(await screen.findByText('flour')).toBeInTheDocument()
    expect(screen.queryByText('chicken thighs')).toBeNull()
  })

  // A prefetched recipe has no loading state, which used to be what cleared the page.
  it('starts the reviews over when going straight to a prefetched recipe', async () => {
    mockGetRecipe.mockImplementation(async (id: string) => ({ ...baseRecipe, _id: id }))
    const client = createTestQueryClient()
    client.setQueryData(['recipe-prefetch', 'recipe-2'], { ...baseRecipe, _id: 'recipe-2' })
    const { rerender } = renderSingleRecipe(client)
    const first = await screen.findByTestId('ratings-section')

    mockParams.recipeId = 'recipe-2'
    rerender(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/recipes/recipe-2']}>
          <HelmetProvider>
            <SingleRecipe />
          </HelmetProvider>
        </MemoryRouter>
      </QueryClientProvider>
    )
    expect(screen.getByTestId('ratings-section')).not.toBe(first)
    mockParams.recipeId = 'recipe-1'
  })

  it('renders the recipe when recipeServings localStorage holds invalid JSON or a non-array (no crash)', async () => {
    mockGetRecipe.mockResolvedValue(baseRecipe)

    localStorage.setItem('recipeServings', '{ not-valid-json')
    const { unmount } = renderSingleRecipe()
    expect(await screen.findByText('Chicken Tacos')).toBeInTheDocument()
    unmount()

    localStorage.setItem('recipeServings', '{}')
    renderSingleRecipe()
    expect(await screen.findByText('Chicken Tacos')).toBeInTheDocument()
  })

  it('shows a calories-only nutrition view when only calories are present', async () => {
    // Stored recipes can have a `nutritionData` object with just a calorie
    // count (no `totalNutrients`); it renders the calories-only view, not an
    // empty facts table, and must not throw.
    mockGetRecipe.mockResolvedValue({
      ...baseRecipe,
      nutritionData: { calories: 800 },
    })
    renderSingleRecipe()
    await screen.findByText('Chicken Tacos')
    expect(screen.getByText('Nutrition')).toBeInTheDocument()
    // 800 / 4 servings = 200 calories per serving
    expect(screen.getByText('200')).toBeInTheDocument()
    // no bars or table without nutrient maps
    expect(screen.queryByText('Protein')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows each nutrient once, with its share of the daily value', async () => {
    mockGetRecipe.mockResolvedValue({
      ...baseRecipe,
      nutritionData: {
        calories: 800,
        totalNutrients: {
          PROCNT: { quantity: 212 },
          FIBTG: { quantity: 22.4 },
          SUGAR: { quantity: 16 },
          NA: { quantity: 4168 },
        },
      },
    })
    renderSingleRecipe()
    // 212 / 4 servings is 53 g, over the 50 g daily value, so its bar is full.
    const protein = (await screen.findByText('Protein')).closest<HTMLElement>('.nd-macro')!
    expect(protein).toHaveTextContent('Protein53 g 106%')
    expect(protein.querySelector<HTMLElement>('.nd-fill')!.style.width).toBe('100%')
    expect(screen.getByText('Fiber').closest('.nd-macro')).toHaveTextContent('Fiber6 g 20%')
    expect(screen.getByRole('row', { name: /Sodium/ })).toHaveTextContent('Sodium1,042 mg 45%')
    // Sugars have no daily value, and this recipe has no fat on record.
    expect(screen.getByRole('row', { name: /Sugars/ })).not.toHaveTextContent('%')
    expect(screen.queryByText('Fat')).toBeNull()
    expect(screen.queryAllByText(/protein/i)).toHaveLength(1)
  })

  it.each([
    ['the author', 'author-uid', false],
    ['anyone else', 'someone-else', true],
  ])('Rate button for %s', async (_who, uid, shown) => {
    const getUID = AuthAPI.getUID as ReturnType<typeof vi.fn>
    getUID.mockReturnValue(uid)
    mockGetRecipe.mockResolvedValue({ ...baseRecipe, userId: 'author-uid' })
    renderSingleRecipe()
    await screen.findByRole('button', { name: /print/i })
    expect(!!screen.queryByRole('button', { name: 'Rate' })).toBe(shown)
    getUID.mockReturnValue(null)
  })
})
