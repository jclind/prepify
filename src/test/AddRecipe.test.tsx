import React from 'react'
import { vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import AddRecipe from 'src/pages/AddRecipe/AddRecipe'
import {
  USERNAME_REQUIRED_MESSAGE,
  USERNAME_REQUIRED_UNSAVED_MESSAGE,
} from 'src/pages/AddRecipe/useRecipeForm'
import RecipeAPI from 'src/api/recipes'

const { navigateFn, toastSuccess, toastError, toastBase, draftCreate, draftDelete, draftGet, draftUpdate } =
  vi.hoisted(() => ({
    navigateFn: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    // The base callable toast() — used for the neutral "pending review" and
    // "ingredients still loading" notices.
    toastBase: vi.fn(),
    draftCreate: vi.fn(),
    draftUpdate: vi.fn(),
    draftDelete: vi.fn(),
    draftGet: vi.fn(),
  }))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom'
  )
  return { ...actual, useNavigate: () => navigateFn }
})

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(toastBase, { success: toastSuccess, error: toastError })
  return { toast, default: toast }
})

vi.mock('src/api/recipes', () => ({
  default: { addRecipe: vi.fn(), editRecipe: vi.fn() },
  ADD_RECIPE_AUTH_ERROR: 'AUTH_ERROR',
}))

vi.mock('src/api/auth', () => ({
  default: { getUID: vi.fn().mockReturnValue(null) },
}))

// Signed-in via AuthContext: the D3 tests exercise the *content* gate (does
// entered content produce a draft?), which the V8 signed-in gate sits in front
// of — so a signed-in user is what keeps those assertions about autosave valid.
vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'test-uid' } }),
}))

// Draft autosave hits this API through useDraftAutosave; mocked so the D3
// tests can assert when a draft is (not) created. Everything resolves null,
// matching the real client's unauthenticated no-op.
vi.mock('src/api/drafts', () => ({
  default: {
    createDraft: draftCreate,
    updateDraft: draftUpdate,
    deleteDraft: draftDelete,
    getDraft: draftGet,
    listDrafts: vi.fn().mockResolvedValue([]),
    warmAuth: vi.fn(),
    flushDraftKeepalive: vi.fn(() => true),
  },
  DRAFT_LIMIT_CODE: 'DRAFT_LIMIT',
}))

vi.mock('react-top-loading-bar', () => ({ default: () => null }))

// Strip the character-limit guard so tests can type any length string
vi.mock('src/Components/Form/FormInput', () => ({
  default: ({ val, setVal, placeholder, type, onEnter, onBlur }: any) => (
    <input
      type={type || 'text'}
      placeholder={placeholder}
      value={val ?? ''}
      onChange={e => setVal(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && onEnter) onEnter() }}
      onBlur={onBlur}
    />
  ),
}))

vi.mock('src/pages/AddRecipe/ImagePicker/ImagePicker', () => ({
  default: ({ setImage }: any) => (
    <button
      data-testid='set-image'
      onClick={() => setImage(new File([''], 'photo.jpg', { type: 'image/jpeg' }))}
    >
      Set Image
    </button>
  ),
}))

vi.mock('src/pages/AddRecipe/MealTypeSelector/MealTypeSelector', () => ({
  default: ({ setMealTypes }: any) => (
    <button data-testid='set-meal-type' onClick={() => setMealTypes(['dinner'])}>
      Set Meal Type
    </button>
  ),
}))

vi.mock('src/pages/AddRecipe/CuisineSelector/CuisineSelector', () => ({
  default: () => null,
}))

vi.mock('src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer', () => ({
  default: ({ setIngredients, statusById, setItemStatus }: any) => (
    <>
      {/* Expose the lifted status map so hydration-seeding tests can assert
          on it without reimplementing the row UI. */}
      <span data-testid='status-map'>{JSON.stringify(statusById)}</span>
      <button
        data-testid='add-ingredient'
        onClick={() =>
          setIngredients([
            {
              id: 'ingr-1',
              parsedIngredient: {
                ingredient: 'Flour',
                quantity: 2,
                unit: 'cups',
                comment: null,
                originalIngredientString: '2 cups Flour',
              },
              // Priced, so a plain submit doesn't stop at the unpriced warning.
              ingredientData: { name: 'flour', totalPriceUSACents: 120 },
            },
          ])
        }
      >
        Add Ingredient
      </button>
      <button
        data-testid='add-unpriced-ingredient'
        onClick={() =>
          setIngredients([
            {
              id: 'ingr-2',
              parsedIngredient: {
                ingredient: 'cilantro',
                quantity: 0.25,
                unit: 'cup',
                comment: 'chopped',
                originalIngredientString: '1/4 cup chopped cilantro',
              },
              ingredientData: { name: 'cilantro' },
            },
          ])
        }
      >
        Add Unpriced Ingredient
      </button>
      {/* Drive the lifted enrichment-status map the way the real container
          does: loading while a lookup is in flight, error on a settled
          failure, null once settled clean. */}
      <button
        data-testid='ingredient-loading'
        onClick={() => setItemStatus('ingr-1', 'loading')}
      >
        Start Lookup
      </button>
      <button
        data-testid='ingredient-errored'
        onClick={() => setItemStatus('ingr-1', 'error')}
      >
        Fail Lookup
      </button>
      <button
        data-testid='ingredient-settled'
        onClick={() => setItemStatus('ingr-1', null)}
      >
        Settle Lookup
      </button>
    </>
  ),
}))

vi.mock('src/pages/AddRecipe/Instructions/InstructionsContainer', () => ({
  default: ({ setInstructions }: any) => (
    <>
      <button
        data-testid='add-instruction'
        onClick={() =>
          setInstructions([{ id: 'instr-1', content: 'Mix well', index: 1 }])
        }
      >
        Add Instruction
      </button>
      {/* What the form saved while a section label still took a step number. */}
      <button
        data-testid='add-misnumbered-instructions'
        onClick={() =>
          setInstructions([
            { id: 'lbl-1', label: 'For the sauce' },
            { id: 'instr-1', content: 'Melt the butter', index: 2 },
            { id: 'instr-2', content: 'Stir in the flour', index: 3 },
          ])
        }
      >
        Add Misnumbered Instructions
      </button>
    </>
  ),
}))

vi.mock('src/pages/AddRecipe/TimeInput/TimeInput', () => ({
  default: ({ setVal }: any) => (
    <button data-testid='set-time' onClick={() => setVal({ hours: 0, minutes: 30 })}>
      Set Time
    </button>
  ),
}))

const mockAddRecipe = RecipeAPI.addRecipe as ReturnType<typeof vi.fn>

const renderAddRecipe = (
  options: { initialEntries?: string[]; initialRecipe?: any } = {}
) => {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <MemoryRouter initialEntries={options.initialEntries ?? ['/']}>
          <AddRecipe initialRecipe={options.initialRecipe} />
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>
  )
}

const fillAllFields = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByPlaceholderText('Add a title to your recipe.'), 'My Great Recipe')
  await user.click(screen.getByTestId('set-image'))
  await user.type(
    screen.getByPlaceholderText('Add a description to your recipe'),
    'A delicious recipe'
  )
  await user.type(
    screen.getByPlaceholderText('How many servings does your recipe make?'),
    '4'
  )
  await user.click(screen.getAllByTestId('set-time')[0]) // PrepTime
  await user.click(screen.getByTestId('add-ingredient'))
  await user.click(screen.getByTestId('add-instruction'))
  await user.click(screen.getByTestId('set-meal-type'))
}

describe('AddRecipe form', () => {
  beforeAll(() => {
    // jsdom doesn't implement scrollIntoView
    HTMLElement.prototype.scrollIntoView = vi.fn() as any
  })

  beforeEach(() => {
    mockAddRecipe.mockReset()
    ;(RecipeAPI.editRecipe as ReturnType<typeof vi.fn>).mockReset()
    navigateFn.mockReset()
    toastSuccess.mockReset()
    toastError.mockReset()
    toastBase.mockReset()
    draftCreate.mockReset()
    draftCreate.mockResolvedValue(null)
    draftUpdate.mockReset()
    draftUpdate.mockResolvedValue(null)
    draftDelete.mockReset()
    draftDelete.mockResolvedValue(undefined)
    draftGet.mockReset()
    draftGet.mockResolvedValue(null)
  })

  describe('unpriced ingredient warning', () => {
    const fillWithUnpriced = async (user: ReturnType<typeof userEvent.setup>) => {
      await fillAllFields(user)
      await user.click(screen.getByTestId('add-unpriced-ingredient'))
      await waitFor(() =>
        expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
      )
      await user.click(screen.getByText('Create Recipe'))
    }

    it('asks before publishing, listing the line the author typed', async () => {
      const user = userEvent.setup()
      renderAddRecipe()
      await fillWithUnpriced(user)
      expect(await screen.findByText('1 ingredient has no price')).toBeInTheDocument()
      expect(screen.getByText('1/4 cup chopped cilantro')).toBeInTheDocument()
      expect(mockAddRecipe).not.toHaveBeenCalled()
    })

    it('"Publish anyway" publishes once', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
      renderAddRecipe()
      await fillWithUnpriced(user)
      await user.click(await screen.findByRole('button', { name: 'Publish anyway' }))
      await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))
      expect(navigateFn).toHaveBeenCalledWith('/recipes/new-1')
    })
  })

  it('clicking "Create Recipe" when valid calls RecipeAPI.addRecipe with the mapped payload and navigates', async () => {
    const user = userEvent.setup()
    mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
    renderAddRecipe()
    await fillAllFields(user)
    // Trailing whitespace on the title must be trimmed out of the payload.
    await user.type(
      screen.getByPlaceholderText('Add a title to your recipe.'),
      '   '
    )
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))

    // The submit maps form state → API payload (see useRecipeForm.handleSubmit):
    // trimmed title, numeric servings, prep time flattened to minutes.
    const payload = mockAddRecipe.mock.calls[0][0]
    expect(payload).toEqual(
      expect.objectContaining({
        title: 'My Great Recipe',
        description: 'A delicious recipe',
        servings: 4,
        prepTime: 30,
        mealTypes: ['dinner'],
      })
    )
    expect(payload.recipeImage).toBeInstanceOf(File)
    expect(payload.ingredients).toHaveLength(1)
    expect(payload.instructions).toHaveLength(1)
    // Servings is a raw string in form state (FormInput's honest setVal); the
    // submit boundary coerces it to a real number — the payload carries 4, not
    // '4'. (The toEqual above already distinguishes them; assert the type too so
    // the coercion boundary is explicit.)
    expect(typeof payload.servings).toBe('number')
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/recipes/new-1'))
    expect(toastSuccess).toHaveBeenCalledWith('Recipe published.')
  })

  it('opens the published recipe without waiting for its draft to be deleted', async () => {
    const user = userEvent.setup()
    draftGet.mockResolvedValue({ _id: 'd1', title: '', updatedAt: '1' })
    draftDelete.mockReturnValueOnce(new Promise(() => {}))
    mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
    renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })
    await screen.findByText(/Drafts don't save your image/i)
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(draftDelete).toHaveBeenCalledWith('d1'))
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/recipes/new-1'))
    expect(toastSuccess).toHaveBeenCalledWith('Recipe published.')
  })

  it('announces a field error and ties it to its input', async () => {
    const user = userEvent.setup()
    renderAddRecipe()
    await user.click(screen.getByText('Create Recipe'))

    expect(screen.getByText('Description is required')).toHaveAttribute('role', 'alert')
    expect(
      screen.getByPlaceholderText('Add a description to your recipe')
    ).toHaveAccessibleDescription('Description is required')
  })

  it('scrolls to the first field with an error, on every failed submit', async () => {
    const user = userEvent.setup()
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scroll(this.getAttribute('aria-labelledby'))
    } as any
    renderAddRecipe()
    await user.click(screen.getByText('Create Recipe'))
    expect(scroll.mock.calls).toEqual([['section-title']])

    await user.type(screen.getByPlaceholderText('Add a title to your recipe.'), 'Soup')
    await user.click(screen.getByText('Create Recipe'))
    expect(scroll.mock.calls).toEqual([['section-title'], ['section-image-picker']])
  })

  it('numbers the steps again on submit, skipping section labels', async () => {
    const user = userEvent.setup()
    mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
    renderAddRecipe()
    await fillAllFields(user)
    await user.click(screen.getByTestId('add-misnumbered-instructions'))
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))

    expect(mockAddRecipe.mock.calls[0][0].instructions).toEqual([
      { id: 'lbl-1', label: 'For the sauce' },
      { id: 'instr-1', content: 'Melt the butter', index: 1 },
      { id: 'instr-2', content: 'Stir in the flour', index: 2 },
    ])
  })

  it('shows a pending-review notice (not "published") when the recipe is held for review', async () => {
    const user = userEvent.setup()
    mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: true })
    renderAddRecipe()
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    // Still navigates to the (owner-visible) recipe, but the notice replaces the
    // usual success toast so the owner knows it isn't public yet.
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/recipes/new-1'))
    expect(toastSuccess).not.toHaveBeenCalledWith('Recipe published.')
    expect(toastBase).toHaveBeenCalledWith(
      expect.stringMatching(/pending review/i),
      expect.anything()
    )
  })

  // DV-P3: an account with no username is sent to pick one, then back to its draft.
  it('sends an author with no username to pick one, then back to the draft', async () => {
    const user = userEvent.setup()
    mockAddRecipe.mockResolvedValue({ status: 'username-required' })
    draftUpdate.mockResolvedValue({ _id: 'd1', updatedAt: '2' })
    draftGet.mockResolvedValue({
      _id: 'd1',
      userId: 'u1',
      createdAt: '1',
      updatedAt: '1',
      title: '',
    })
    renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })
    await waitFor(() => expect(draftGet).toHaveBeenCalled())
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() =>
      expect(navigateFn).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: { pathname: '/add-recipe', search: '?draftId=d1', hash: '' } },
      })
    )
    expect(toastBase).toHaveBeenCalledWith(USERNAME_REQUIRED_MESSAGE, expect.anything())
    expect(toastError).not.toHaveBeenCalled()
  })

  // Codex on DV-P3: a draft created after Publish was clicked still gets linked.
  it('links back to a draft first saved during the refused publish', async () => {
    const user = userEvent.setup()
    draftCreate.mockResolvedValue({ _id: 'd2', userId: 'u1', createdAt: '1', updatedAt: '1' })
    mockAddRecipe.mockResolvedValue({ status: 'username-required' })
    renderAddRecipe({ initialEntries: ['/add-recipe'] })
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    expect(draftCreate).not.toHaveBeenCalled()
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() =>
      expect(navigateFn).toHaveBeenCalledWith('/create-username', {
        replace: true,
        state: { from: { pathname: '/add-recipe', search: '?draftId=d2', hash: '' } },
      })
    )
    expect(draftCreate).toHaveBeenCalledTimes(1)
  })

  // Neon on DV-P3: leaving without a saved draft would lose the recipe.
  it('stays on the form when the draft for a refused publish cannot be saved', async () => {
    const user = userEvent.setup()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    draftCreate.mockRejectedValue(new Error('drafts down'))
    mockAddRecipe.mockResolvedValue({ status: 'username-required' })
    renderAddRecipe({ initialEntries: ['/add-recipe'] })
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        USERNAME_REQUIRED_UNSAVED_MESSAGE,
        expect.anything()
      )
    )
    expect(navigateFn).not.toHaveBeenCalled()
    expect(screen.getByText('Create Recipe').closest('button')).not.toBeDisabled()
    consoleError.mockRestore()
  })

  // DV-20: the recipe saved without nutrition facts, so the author hears why
  // right after the usual toast.
  it('tells the author when the daily nutrition limit left a new recipe without nutrition facts', async () => {
    const user = userEvent.setup()
    mockAddRecipe.mockResolvedValue({
      status: 'success',
      id: 'new-1',
      pendingReview: false,
      nutritionProblem: 'daily-limit',
    })
    renderAddRecipe()
    await fillAllFields(user)
    await waitFor(() =>
      expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
    )
    await user.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/recipes/new-1'))
    expect(toastSuccess).toHaveBeenCalledWith('Recipe published.')
    expect(toastBase).toHaveBeenCalledWith(
      "Nutrition facts weren't added. Today's nutrition lookup limit was reached. Edit the recipe tomorrow to add them.",
      expect.anything()
    )
  })

  it('tells the author when an edit could not update nutrition facts', async () => {
    const user = userEvent.setup()
    renderAddRecipe({
      initialRecipe: {
        _id: 'r0',
        title: 'Salad',
        recipeImage: 'https://img.test/r0.png',
        description: 'Toss and serve',
        servings: 2,
        prepTime: 5,
        cookTime: 0,
        fridgeLife: 0,
        freezerLife: 0,
        ingredients: [
          {
            id: 'row-ok',
            parsedIngredient: {
              ingredient: 'greens',
              quantity: 1,
              unit: 'cup',
              comment: null,
              originalIngredientString: '1 cup greens',
            },
            ingredientData: { totalPriceUSACents: 120, imagePath: '' },
          },
        ],
        instructions: [{ id: 's1', content: 'Toss', index: 1 }],
        cuisine: '',
        mealTypes: ['lunch'],
        nutritionLabels: [],
        nutritionData: { uri: 'kept' },
      },
    })
    const editRecipe = RecipeAPI.editRecipe as ReturnType<typeof vi.fn>
    editRecipe.mockResolvedValue({
      status: 'success',
      recipe: { _id: 'r0', status: 'published' },
      nutritionProblem: 'failed',
    })
    await user.click(screen.getByText('Save Changes'))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Recipe updated.'))
    expect(toastBase).toHaveBeenCalledWith(
      "Nutrition facts couldn't be updated this time. Edit the recipe later to try again.",
      expect.anything()
    )
  })

  it('says "added", not "updated", when the edited recipe had no nutrition facts', async () => {
    const user = userEvent.setup()
    renderAddRecipe({
      initialRecipe: {
        _id: 'r0',
        title: 'Salad',
        recipeImage: 'https://img.test/r0.png',
        description: 'Toss and serve',
        servings: 2,
        prepTime: 5,
        cookTime: 0,
        fridgeLife: 0,
        freezerLife: 0,
        ingredients: [
          {
            id: 'row-ok',
            parsedIngredient: {
              ingredient: 'greens',
              quantity: 1,
              unit: 'cup',
              comment: null,
              originalIngredientString: '1 cup greens',
            },
            ingredientData: { totalPriceUSACents: 120, imagePath: '' },
          },
        ],
        instructions: [{ id: 's1', content: 'Toss', index: 1 }],
        cuisine: '',
        mealTypes: ['lunch'],
        nutritionLabels: [],
      },
    })
    const editRecipe = RecipeAPI.editRecipe as ReturnType<typeof vi.fn>
    editRecipe.mockResolvedValue({
      status: 'success',
      recipe: { _id: 'r0', status: 'published' },
      nutritionProblem: 'daily-limit',
    })
    await user.click(screen.getByText('Save Changes'))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Recipe updated.'))
    expect(toastBase).toHaveBeenCalledWith(
      "Nutrition facts weren't added. Today's nutrition lookup limit was reached. Edit the recipe tomorrow to add them.",
      expect.anything()
    )
  })

  // --- Submit guard regressions (High #2 fix) ---
  describe('submit guard while loading', () => {
    it('does not call addRecipe a second time if already loading', async () => {
      const user = userEvent.setup()
      // Never-resolving promise keeps addRecipeLoading=true for the duration of the test
      mockAddRecipe.mockReturnValue(new Promise(() => {}))
      renderAddRecipe()
      await fillAllFields(user)
      await waitFor(() =>
        expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
      )

      const submitBtn = screen.getByText('Create Recipe').closest('button')!
      await user.click(submitBtn)
      // The button now renders a TailSpin instead of text; click the button directly.
      await user.click(submitBtn)

      expect(mockAddRecipe).toHaveBeenCalledTimes(1)
    })
  })

  // --- Error discrimination (High #4 fix) ---
  describe('error discrimination', () => {
    it('shows session-expired message on the AUTH_ERROR sentinel and does not navigate', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'auth-error' })
      renderAddRecipe()
      await fillAllFields(user)
      await waitFor(() =>
        expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
      )
      await user.click(screen.getByText('Create Recipe'))
      // Match by intent ("session" or "sign in") rather than the exact string
      await waitFor(() =>
        expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/session|sign in/i))
      )
      expect(navigateFn).not.toHaveBeenCalled()
    })

    it('shows an offline publish in the shared connection notice', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'error', message: 'Not published.', unreachable: true })
      renderAddRecipe()
      await fillAllFields(user)
      await waitFor(() =>
        expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
      )
      await user.click(screen.getByText('Create Recipe'))
      await waitFor(() =>
        expect(toastError).toHaveBeenCalledWith(
          'Not published.',
          expect.objectContaining({ id: 'api-unreachable' })
        )
      )
    })

    describe('the id a publish is sent with', () => {
      const FAILED = { status: 'error', message: 'No answer.' }
      const DRAFT = { _id: 'draft-1', title: '', updatedAt: 'v1' }
      const fromDraft = { initialEntries: ['/add-recipe?draftId=draft-1'] }

      beforeEach(() => {
        localStorage.clear()
        draftGet.mockResolvedValue(DRAFT)
      })

      const openAndFill = async (
        user: ReturnType<typeof userEvent.setup>,
        options?: Parameters<typeof renderAddRecipe>[0]
      ) => {
        const view = renderAddRecipe(options)
        if (options) await waitFor(() => expect(draftGet).toHaveBeenCalled())
        await fillAllFields(user)
        return view
      }
      const publish = async (user: ReturnType<typeof userEvent.setup>, result: object) => {
        mockAddRecipe.mockClear()
        mockAddRecipe.mockResolvedValue(result)
        await waitFor(() =>
          expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
        )
        await user.click(screen.getByText('Create Recipe'))
        await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))
        return mockAddRecipe.mock.calls[0][2]
      }

      it('stays the same on the next try, and another form gets another', async () => {
        const user = userEvent.setup()
        const { unmount } = await openAndFill(user)
        const first = await publish(user, FAILED)
        expect(first).toMatch(/^[\w-]{1,64}$/)
        expect(await publish(user, FAILED)).toBe(first)
        unmount()

        await openAndFill(user)
        expect(await publish(user, FAILED)).not.toBe(first)
      })

      it('survives a reload of the draft', async () => {
        const user = userEvent.setup()
        const { unmount } = await openAndFill(user, fromDraft)
        const first = await publish(user, FAILED)
        unmount()

        await openAndFill(user, fromDraft)
        expect(await publish(user, FAILED)).toBe(first)
      })

      it('survives a reload when the draft is only saved after the first try', async () => {
        const user = userEvent.setup()
        draftCreate.mockResolvedValue({ ...DRAFT, userId: 'u1', createdAt: '1' })
        const { unmount } = await openAndFill(user)
        expect(draftCreate).not.toHaveBeenCalled()
        const first = await publish(user, FAILED)
        await waitFor(() => expect(draftCreate).toHaveBeenCalled(), { timeout: 3000 })
        await waitFor(() => expect(localStorage).toHaveLength(1))
        unmount()

        await openAndFill(user, fromDraft)
        expect(await publish(user, FAILED)).toBe(first)
      })

      // The draft can outlive its publish: a failed delete, or Back right after it.
      it('is not used again once a publish is confirmed', async () => {
        const user = userEvent.setup()
        const { unmount } = await openAndFill(user, fromDraft)
        const first = await publish(user, FAILED)
        expect(await publish(user, { status: 'success', id: 'r1', pendingReview: false })).toBe(first)
        await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/recipes/r1'))
        unmount()

        await openAndFill(user, fromDraft)
        expect(await publish(user, FAILED)).not.toBe(first)
      })

      it('is not used again when another tab published the draft since', async () => {
        const user = userEvent.setup()
        await openAndFill(user, fromDraft)
        const first = await publish(user, FAILED)
        localStorage.clear() // what the other tab's confirmed publish does
        expect(await publish(user, FAILED)).not.toBe(first)
      })
    })

    it('does not navigate when addRecipe returns null', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'error', message: 'Failed to create recipe. Please try again.' })
      renderAddRecipe()
      await fillAllFields(user)
      await waitFor(() =>
        expect(screen.getByText('Create Recipe').closest('button')).toHaveClass('valid')
      )
      await user.click(screen.getByText('Create Recipe'))
      await waitFor(() =>
        expect(toastError).toHaveBeenCalledWith('Failed to create recipe. Please try again.')
      )
      expect(navigateFn).not.toHaveBeenCalled()
    })
  })

  // --- Additional validation edge cases ---
  describe('validation edge cases', () => {
    // D9 (CR-28): 0 minutes is a valid prep time, so a recipe saved with it must
    // open in the edit form with it, not as a blank required field.
    it('a recipe saved with 0 minutes of prep opens for editing without a prep-time error', async () => {
      const user = userEvent.setup()
      renderAddRecipe({
        initialRecipe: {
          _id: 'r0',
          title: 'No-prep salad',
          recipeImage: 'https://img.test/r0.png',
          description: 'Toss and serve',
          servings: 2,
          prepTime: 0,
          cookTime: 0,
          fridgeLife: 0,
          freezerLife: 0,
          ingredients: [
            {
              id: 'row-ok',
              parsedIngredient: {
                ingredient: 'greens',
                quantity: 1,
                unit: 'cup',
                comment: null,
                originalIngredientString: '1 cup greens',
              },
              ingredientData: { totalPriceUSACents: 120, imagePath: '' },
            },
          ],
          instructions: [{ id: 's1', content: 'Toss', index: 1 }],
          cuisine: '',
          mealTypes: ['lunch'],
          nutritionLabels: [],
        },
      })
      const editRecipe = RecipeAPI.editRecipe as ReturnType<typeof vi.fn>
      editRecipe.mockResolvedValue({ status: 'success', recipe: { _id: 'r0', status: 'published' } })
      await user.click(screen.getByText('Save Changes'))
      expect(screen.queryByText('Prep time is required')).toBeNull()
      // The save goes through, still with 0 minutes of prep.
      await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
      expect(editRecipe.mock.calls[0][1].prepTime).toBe(0)
    })
  })

  describe('submit gate while ingredient enrichment is in flight (bug-hunt M3)', () => {
    it('blocks submission while a row is loading, then clears and submits once settled', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
      renderAddRecipe()
      await fillAllFields(user)
      await user.click(screen.getByTestId('ingredient-loading'))

      // Submitting mid-enrichment must not persist the recipe (it would store
      // ingredientData:null and understate the serving price forever).
      await user.click(screen.getByText('Create Recipe'))
      expect(mockAddRecipe).not.toHaveBeenCalled()
      expect(
        screen.getByText(/ingredient details are still loading/i)
      ).toBeInTheDocument()
      // The block is transient, so the user is told to wait (neutral toast, not
      // an error).
      expect(toastBase).toHaveBeenCalledTimes(1)
      expect(toastBase.mock.calls[0][0]).toMatch(/still loading/i)

      // Enrichment settles → the field error clears reactively, no resubmit.
      await user.click(screen.getByTestId('ingredient-settled'))
      await waitFor(() =>
        expect(
          screen.queryByText(/ingredient details are still loading/i)
        ).toBeNull()
      )
      await user.click(screen.getByText('Create Recipe'))
      await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))
    })

    it('does not block on a row that settled as errored (informed degradation)', async () => {
      const user = userEvent.setup()
      mockAddRecipe.mockResolvedValue({ status: 'success', id: 'new-1', pendingReview: false })
      renderAddRecipe()
      await fillAllFields(user)
      // The row failed enrichment: the user has been told (row error + retry
      // affordance) and may still publish without price data.
      await user.click(screen.getByTestId('ingredient-errored'))
      await user.click(screen.getByText('Create Recipe'))
      await waitFor(() => expect(mockAddRecipe).toHaveBeenCalledTimes(1))
    })
  })

  describe('draft autosave gate (bug-hunt D3)', () => {
    it('creates a draft for pre-title content when leaving the page', async () => {
      const user = userEvent.setup()
      const { unmount } = renderAddRecipe()
      // Substantial content, no title — previously never autosaved (the create
      // gate was title-only), so a refresh/navigation lost all of it.
      await user.type(
        screen.getByPlaceholderText('Add a description to your recipe'),
        'Slow-simmered tomato base'
      )
      await user.click(screen.getByTestId('add-ingredient'))
      // Navigating away fires the unmount flush, which must now persist it.
      // (Asserted via lastCall, not a count — on a slow run the 1.5s debounce
      // can legitimately fire once before the unmount flush does.)
      unmount()
      expect(draftCreate).toHaveBeenCalled()
      const saved = draftCreate.mock.lastCall![0]
      expect(saved).toEqual(
        expect.objectContaining({
          title: '',
          description: 'Slow-simmered tomato base',
        })
      )
      expect(saved.ingredients).toHaveLength(1)
    })

    it('never creates a draft from an untouched form', async () => {
      const { unmount } = renderAddRecipe()
      unmount()
      expect(draftCreate).not.toHaveBeenCalled()
    })
  })

  describe('resume hydration vs in-flight keystrokes (W15 bug 3)', () => {
    it('does not clobber a field the user edits while the draft is still loading', async () => {
      const user = userEvent.setup()
      // Control the draft GET so we can type during the sub-second load window.
      let resolveDraft!: (d: any) => void
      draftGet.mockReturnValue(
        new Promise(res => {
          resolveDraft = res
        })
      )
      renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })

      // The user starts typing a title before the draft comes back.
      await user.type(
        screen.getByPlaceholderText('Add a title to your recipe.'),
        'My own title'
      )

      // The draft now lands with its OWN title plus an untouched field.
      await act(async () => {
        resolveDraft({
          _id: 'd1',
          userId: 'u1',
          createdAt: '1',
          updatedAt: '1',
          title: 'Draft title',
          description: 'Draft description',
        })
      })

      // Pre-fix HYDRATE spread the draft over the form and overwrote the title
      // the user was typing. The user's in-progress edit must survive, while the
      // untouched description still hydrates from the draft.
      await waitFor(() =>
        expect(
          screen.getByPlaceholderText('Add a description to your recipe')
        ).toHaveValue('Draft description')
      )
      expect(
        screen.getByPlaceholderText('Add a title to your recipe.')
      ).toHaveValue('My own title')
    })
  })

  describe('a draft that fails to load (CR-P4)', () => {
    const tryAgain = async (user: ReturnType<typeof userEvent.setup>) =>
      user.click(await screen.findByRole('button', { name: 'Try again' }))

    it('keeps the form away until a retry loads the draft, so nothing overwrites it', async () => {
      const user = userEvent.setup()
      draftGet
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
        .mockResolvedValueOnce({
          _id: 'd1',
          userId: 'u1',
          createdAt: '1',
          updatedAt: '1',
          title: 'Recovered draft',
          description: 'from the server',
        })
      renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })

      await tryAgain(user)
      await waitFor(() => expect(draftGet).toHaveBeenCalledTimes(2))
      const title = screen.getByPlaceholderText('Add a title to your recipe.')
      expect(title).not.toBeVisible()
      expect(
        screen.queryByRole('button', { name: 'Create Recipe' })
      ).toBeNull()

      await tryAgain(user)
      await waitFor(() => expect(title).toBeVisible())
      expect(title).toHaveValue('Recovered draft')
      expect(
        screen.getByPlaceholderText('Add a description to your recipe')
      ).toHaveValue('from the server')
    })

    it('starts fresh when the retry finds the draft is gone', async () => {
      const user = userEvent.setup()
      draftGet
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
        .mockRejectedValueOnce({
          isAxiosError: true,
          response: { status: 404, data: { error: 'Draft not found' } },
        })
      renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })

      await tryAgain(user)
      await waitFor(() =>
        expect(toastError).toHaveBeenCalledWith(
          "Couldn't load that draft — starting a new one."
        )
      )
      expect(
        screen.getByPlaceholderText('Add a title to your recipe.')
      ).toHaveValue('')
    })
  })

  describe('unenriched persisted rows surface as errored (review fix)', () => {
    const parsed = (original: string) => ({
      ingredient: 'flour',
      quantity: 2,
      unit: 'cups',
      comment: null,
      originalIngredientString: original,
    })

    it('marks ingredientData:null rows errored when a draft is resumed', async () => {
      // A draft autosaved while a lookup was in flight: one unenriched row,
      // one enriched row, one label (no data by design).
      draftGet.mockResolvedValue({
        _id: 'd1',
        userId: 'u1',
        createdAt: '1',
        updatedAt: '1',
        title: 'Resumed soup',
        ingredients: [
          { id: 'row-null', parsedIngredient: parsed('2 cups flour'), ingredientData: null },
          {
            id: 'row-ok',
            parsedIngredient: parsed('1 cup milk'),
            ingredientData: { totalPriceUSACents: 120, imagePath: '' },
          },
          { id: 'label-1', label: 'For the sauce' },
        ],
      })
      renderAddRecipe({ initialEntries: ['/add-recipe?draftId=d1'] })
      // Hydration must seed the unenriched row as errored (retryable), and
      // leave settled/label rows alone — otherwise the row renders as settled
      // and the recipe publishes with ingredientData:null (the M3 bug back
      // through the draft path).
      await waitFor(() =>
        expect(screen.getByTestId('status-map')).toHaveTextContent(
          '"row-null":"error"'
        )
      )
      expect(screen.getByTestId('status-map')).not.toHaveTextContent('row-ok')
      expect(screen.getByTestId('status-map')).not.toHaveTextContent('label-1')
    })

    it('marks stored ingredientData:null rows errored in edit mode', () => {
      const initialRecipe = {
        _id: 'r1',
        title: 'Stored recipe',
        recipeImage: 'https://img.test/r1.png',
        description: 'Persisted before the submit gate existed',
        servings: 4,
        prepTime: 30,
        cookTime: 0,
        fridgeLife: 0,
        freezerLife: 0,
        ingredients: [
          { id: 'row-null', parsedIngredient: parsed('2 cups flour'), ingredientData: null },
          {
            id: 'row-ok',
            parsedIngredient: parsed('1 cup milk'),
            ingredientData: { totalPriceUSACents: 120, imagePath: '' },
          },
        ],
        instructions: [{ id: 's1', content: 'Mix', index: 1 }],
        cuisine: '',
        mealTypes: ['dinner'],
        nutritionLabels: [],
      }
      renderAddRecipe({ initialRecipe })
      expect(screen.getByTestId('status-map')).toHaveTextContent(
        '"row-null":"error"'
      )
      expect(screen.getByTestId('status-map')).not.toHaveTextContent('row-ok')
    })
  })
})
