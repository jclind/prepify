import React from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, type AxiosResponse } from 'axios'
import { toast } from 'react-hot-toast'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useSearchParams } from 'react-router-dom'
import AddRecipe from 'src/pages/AddRecipe/AddRecipe'
import Drafts from 'src/pages/Account/Drafts/Drafts'
import DraftAPI from 'src/api/drafts'
import { RecipeDraftType, RecipeType } from 'types'

const { navigateFn } = vi.hoisted(() => ({ navigateFn: vi.fn() }))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom'
  )
  return { ...actual, useNavigate: () => navigateFn }
})

vi.mock('react-hot-toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  default: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('src/api/recipes', () => ({
  default: { addRecipe: vi.fn() },
  ADD_RECIPE_AUTH_ERROR: 'AUTH_ERROR',
}))

// Signed-in user so DraftAPI methods don't short-circuit on a missing uid.
vi.mock('src/api/auth', () => ({
  default: { getUID: vi.fn().mockReturnValue('test-uid') },
}))

// Signed-in via AuthContext too — useRecipeForm gates autosave on useAuth().user
// (V8): a null user shows "sign in to save drafts" and never autosaves.
vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'test-uid' } }),
}))

vi.mock('src/api/drafts', () => ({
  default: {
    createDraft: vi.fn(),
    updateDraft: vi.fn(),
    listDrafts: vi.fn(),
    getDraft: vi.fn(),
    deleteDraft: vi.fn(),
    warmAuth: vi.fn(),
    flushDraftKeepalive: vi.fn(() => true),
  },
  DRAFT_LIMIT_CODE: 'DRAFT_LIMIT',
  DRAFT_CONFLICT_CODE: 'DRAFT_CONFLICT',
}))

vi.mock('react-top-loading-bar', () => ({ default: () => null }))

vi.mock('src/Components/Form/FormInput', () => ({
  default: ({ val, setVal, placeholder, inputRef }: any) => (
    <input
      ref={inputRef}
      placeholder={placeholder}
      value={val ?? ''}
      onChange={e => setVal(e.target.value)}
    />
  ),
}))

vi.mock('src/pages/AddRecipe/ImagePicker/ImagePicker', () => ({
  default: () => null,
}))
vi.mock('src/pages/AddRecipe/MealTypeSelector/MealTypeSelector', () => ({
  default: () => null,
}))
vi.mock('src/pages/AddRecipe/CuisineSelector/CuisineSelector', () => ({
  default: () => null,
}))
vi.mock(
  'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer',
  () => ({ default: () => null })
)
vi.mock('src/pages/AddRecipe/Instructions/InstructionsContainer', () => ({
  default: () => null,
}))
vi.mock('src/pages/AddRecipe/TimeInput/TimeInput', () => ({
  default: () => null,
}))

const toastError = toast.error as ReturnType<typeof vi.fn>

const mockedDraftAPI = DraftAPI as unknown as {
  createDraft: ReturnType<typeof vi.fn>
  updateDraft: ReturnType<typeof vi.fn>
  listDrafts: ReturnType<typeof vi.fn>
  getDraft: ReturnType<typeof vi.fn>
  deleteDraft: ReturnType<typeof vi.fn>
}

const makeDraft = (overrides: Partial<RecipeDraftType> = {}): RecipeDraftType => ({
  _id: 'draft-1',
  userId: 'test-uid',
  title: 'Resumed Recipe',
  ingredients: [],
  instructions: [],
  createdAt: '1000',
  updatedAt: '2000',
  ...overrides,
})

const renderAt = (ui: React.ReactNode, initialEntry = '/add-recipe') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>
  )
}

const titleField = () =>
  screen.getByPlaceholderText('Add a title to your recipe.')

beforeAll(() => {
  HTMLElement.prototype.scrollTo = vi.fn() as any
})

beforeEach(() => {
  vi.clearAllMocks()
  mockedDraftAPI.listDrafts.mockResolvedValue([])
  mockedDraftAPI.createDraft.mockResolvedValue(makeDraft())
  mockedDraftAPI.updateDraft.mockResolvedValue(makeDraft())
  mockedDraftAPI.getDraft.mockResolvedValue(makeDraft())
  mockedDraftAPI.deleteDraft.mockResolvedValue(undefined)
})

describe('AddRecipe draft autosave', () => {
  it('does not create a draft for an empty form', async () => {
    renderAt(<AddRecipe />)
    // Give any debounce window time to (not) fire.
    await new Promise(r => setTimeout(r, 1700))
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
  })

  it('autosaves a new draft once the user enters content', async () => {
    const user = userEvent.setup()
    renderAt(<AddRecipe />)
    await user.type(
      screen.getByPlaceholderText('Add a title to your recipe.'),
      'Soup'
    )
    await waitFor(
      () => expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1),
      { timeout: 3000 }
    )
    // Empty numeric fields are sent as explicit null (not omitted) so a later
    // clear is actually persisted rather than dropped from the payload.
    expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Soup',
        servings: null,
        prepTime: null,
        cookTime: null,
      })
    )
    await screen.findByText('Draft saved')
  })

  it('re-hydrates when the draft id changes in-place (banner resume, no remount)', async () => {
    // The resume banner navigates to /add-recipe?draftId=… while AddRecipe is
    // already mounted — the route doesn't change, so only the query updates.
    // A harness that flips the query via useSearchParams reproduces that path.
    mockedDraftAPI.getDraft.mockResolvedValue(
      makeDraft({ _id: 'draft-9', title: 'Resumed In Place' })
    )
    const ResumeHarness: React.FC = () => {
      const [, setSearchParams] = useSearchParams()
      return (
        <>
          <button onClick={() => setSearchParams({ draftId: 'draft-9' })}>
            go
          </button>
          <AddRecipe />
        </>
      )
    }
    const user = userEvent.setup()
    renderAt(<ResumeHarness />)
    expect(mockedDraftAPI.getDraft).not.toHaveBeenCalled()

    await user.click(screen.getByText('go'))
    await waitFor(() =>
      expect(mockedDraftAPI.getDraft).toHaveBeenCalledWith('draft-9')
    )
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText('Add a title to your recipe.')
      ).toHaveValue('Resumed In Place')
    )
  })

  it('hydrates the form from an existing draft when resuming via ?draftId', async () => {
    mockedDraftAPI.getDraft.mockResolvedValue(
      makeDraft({ _id: 'draft-9', title: 'Leftover Stew' })
    )
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-9')
    expect(mockedDraftAPI.getDraft).toHaveBeenCalledWith('draft-9')
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText('Add a title to your recipe.')
      ).toHaveValue('Leftover Stew')
    )
    // Resuming alone must not create a brand-new draft.
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    // Drafts don't persist the image, so resuming prompts the user to re-add it.
    expect(
      screen.getByText(/Drafts don't save your image/i)
    ).toBeInTheDocument()
  })

  it('does not show the re-add-image hint on a fresh create form', async () => {
    const user = userEvent.setup()
    renderAt(<AddRecipe />)
    await user.type(
      screen.getByPlaceholderText('Add a title to your recipe.'),
      'Brand New'
    )
    // The user never had an image to lose on a fresh draft.
    expect(screen.queryByText(/Drafts don't save your image/i)).toBeNull()
  })

  it('on a transient load error keeps the draftId and does NOT start a duplicate (finding #3)', async () => {
    // A 500 (vs a 404/403) means the draft probably still exists.
    mockedDraftAPI.getDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500 },
    })
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-7')
    await waitFor(() =>
      expect(mockedDraftAPI.getDraft).toHaveBeenCalledWith('draft-7')
    )
    // No form to type in, so nothing can be saved over draft-7.
    expect(await screen.findByText('Couldn’t load your draft')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('Add a title to your recipe.')
    ).not.toBeVisible()
    await new Promise(r => setTimeout(r, 1700))
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    expect(mockedDraftAPI.updateDraft).not.toHaveBeenCalled()
  })

  it('starts a separate draft after leaving one that would not load', async () => {
    mockedDraftAPI.getDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500 },
    })
    const LeaveHarness: React.FC = () => {
      const [, setSearchParams] = useSearchParams()
      return (
        <>
          <button onClick={() => setSearchParams({})}>leave</button>
          <AddRecipe />
        </>
      )
    }
    const user = userEvent.setup()
    renderAt(<LeaveHarness />, '/add-recipe?draftId=draft-7')
    await screen.findByText('Couldn’t load your draft')

    await user.click(screen.getByText('leave'))
    await waitFor(() => expect(titleField()).toBeVisible())
    await user.type(titleField(), 'Soup')
    await waitFor(
      () => expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1),
      { timeout: 3000 }
    )
    expect(mockedDraftAPI.updateDraft).not.toHaveBeenCalled()
  })

  describe('moving between drafts without leaving the page', () => {
    const fail = { isAxiosError: true, response: { status: 500 } }
    const Harness: React.FC = () => {
      const [, setSearchParams] = useSearchParams()
      return (
        <>
          <button onClick={() => setSearchParams({})}>new recipe</button>
          <button onClick={() => setSearchParams({ draftId: 'old' })}>old</button>
          <button onClick={() => setSearchParams({ draftId: 'new' })}>new</button>
          <AddRecipe />
        </>
      )
    }

    it("never saves one draft's text over another", async () => {
      mockedDraftAPI.getDraft.mockRejectedValueOnce(fail)
      mockedDraftAPI.createDraft.mockResolvedValue(makeDraft({ _id: 'new' }))
      const user = userEvent.setup()
      renderAt(<Harness />, '/add-recipe?draftId=old')
      await screen.findByText('Couldn’t load your draft')
      await user.click(screen.getByText('new recipe'))
      await user.type(titleField(), 'New')
      await screen.findByText('Draft saved', undefined, { timeout: 3000 })

      // Back to the old draft, which loads this time.
      mockedDraftAPI.getDraft.mockResolvedValue(
        makeDraft({ _id: 'old', title: 'Old' })
      )
      await user.click(screen.getByText('old'))
      await waitFor(() => expect(titleField()).toHaveValue('Old'))

      // And forward again to the new one, where saving still works.
      mockedDraftAPI.getDraft.mockResolvedValue(
        makeDraft({ _id: 'new', title: 'New' })
      )
      await user.click(screen.getByText('new'))
      await waitFor(() => expect(titleField()).toHaveValue('New'))
      await user.type(titleField(), 'er')
      await waitFor(
        () =>
          expect(mockedDraftAPI.updateDraft).toHaveBeenCalledWith(
            'new',
            expect.objectContaining({ title: 'Newer' }),
            expect.anything()
          ),
        { timeout: 3000 }
      )
      expect(
        mockedDraftAPI.updateDraft.mock.calls.filter(([id]) => id === 'old')
      ).toEqual([])
    })

    it('saves a new recipe started while a draft was still loading', async () => {
      mockedDraftAPI.getDraft.mockReturnValue(new Promise(() => {}))
      const user = userEvent.setup()
      renderAt(<Harness />, '/add-recipe?draftId=old')
      await user.click(screen.getByText('new recipe'))
      await user.type(titleField(), 'Soup')
      await waitFor(
        () => expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1),
        { timeout: 3000 }
      )
    })
  })

  it('on a 404 load error clears the draftId and lets a fresh draft start (finding #3)', async () => {
    mockedDraftAPI.getDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    })
    const user = userEvent.setup()
    renderAt(<AddRecipe />, '/add-recipe?draftId=gone')
    await waitFor(() =>
      expect(mockedDraftAPI.getDraft).toHaveBeenCalledWith('gone')
    )
    // The stale id is dropped, so typing starts a brand-new draft.
    await user.type(
      screen.getByPlaceholderText('Add a title to your recipe.'),
      'Soup'
    )
    await waitFor(
      () => expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1),
      { timeout: 3000 }
    )
  })

  it('shows an error (not "Draft saved") when the save does not persist (finding #5)', async () => {
    // createDraft resolving null models the no-auth short-circuit: nothing was
    // written, so the indicator must not claim success.
    mockedDraftAPI.createDraft.mockResolvedValue(null)
    const user = userEvent.setup()
    renderAt(<AddRecipe />)
    await user.type(
      screen.getByPlaceholderText('Add a title to your recipe.'),
      'Soup'
    )
    await waitFor(
      () => expect(mockedDraftAPI.createDraft).toHaveBeenCalled(),
      { timeout: 3000 }
    )
    expect(await screen.findByText("Couldn't save draft")).toBeInTheDocument()
    expect(screen.queryByText('Draft saved')).toBeNull()
  })
})

describe('AddRecipe title focus', () => {
  it('starts a new recipe in the title field', () => {
    renderAt(<AddRecipe />)
    expect(titleField()).toHaveFocus()
  })

  it('leaves a resumed draft alone', async () => {
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await waitFor(() => expect(titleField()).toHaveValue('Resumed Recipe'))
    expect(titleField()).not.toHaveFocus()
  })
})

describe('AddRecipe edit mode', () => {
  const recipe: RecipeType = {
    _id: 'recipe-1',
    userId: 'test-uid',
    title: 'Existing Recipe',
    prepTime: 10,
    cookTime: 20,
    servings: 4,
    fridgeLife: 3,
    freezerLife: 30,
    description: 'An existing recipe being edited',
    ingredients: [],
    instructions: [],
    recipeImage: 'https://example.com/img.jpg',
    nutritionData: null,
    totalTime: 30,
    authorUsername: 'chef',
    rating: { rateCount: 0, rateValue: 0 },
    createdAt: '1000',
    editedAt: null,
    servingPrice: 100,
    cuisine: 'Italian',
    mealTypes: ['dinner'],
    nutritionLabels: [],
    views: 0,
    numTimesSaved: 0,
    numTimesMade: 0,
  }

  it('never creates a draft, even when unmounting (e.g. cancel)', async () => {
    const { unmount } = renderAt(<AddRecipe initialRecipe={recipe} />)
    // Let any debounce window pass while the editor is open.
    await new Promise(r => setTimeout(r, 1700))
    // Leaving the editor (cancel/navigation) triggers the unmount flush.
    unmount()
    await new Promise(r => setTimeout(r, 50))
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    expect(mockedDraftAPI.updateDraft).not.toHaveBeenCalled()
  })
})

describe('Drafts tab', () => {
  it('shows an empty state when there are no drafts', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([])
    renderAt(<Drafts />)
    expect(await screen.findByText('No Drafts Yet')).toBeInTheDocument()
  })

  it('lists drafts and deletes one', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([
      makeDraft({ _id: 'd1', title: 'Pasta Bake' }),
    ])
    const user = userEvent.setup()
    renderAt(<Drafts />)
    expect(await screen.findByText('Pasta Bake')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Delete draft'))
    await waitFor(() =>
      expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('d1')
    )
  })

  describe('deleting a draft', () => {
    const httpError = (status?: number) =>
      new AxiosError(
        'failed',
        undefined,
        undefined,
        {},
        status ? ({ status, data: {} } as AxiosResponse) : undefined
      )

    const deleteOne = async () => {
      mockedDraftAPI.listDrafts.mockResolvedValue([makeDraft({ _id: 'd1', title: 'Pasta Bake' })])
      const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')
      const user = userEvent.setup()
      renderAt(<Drafts />)
      await user.click(await screen.findByLabelText('Delete draft'))
      await waitFor(() =>
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['account-counts'] })
      )
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['drafts'] })
    }

    it('refreshes the list and the number on the tab', async () => {
      await deleteOne()
      expect(toastError).not.toHaveBeenCalled()
    })

    it('says so when it fails, and lets the user try again', async () => {
      mockedDraftAPI.deleteDraft.mockRejectedValue(httpError(500))
      await deleteOne()
      expect(toastError).toHaveBeenCalledWith('Could not delete the draft. Please try again.')
      expect(screen.getByLabelText('Delete draft')).toBeEnabled()
    })

    it('stays quiet when the draft was already gone', async () => {
      mockedDraftAPI.deleteDraft.mockRejectedValue(httpError(404))
      await deleteOne()
      expect(toastError).not.toHaveBeenCalled()
    })

    it('leaves an unreachable API to the message it already gets', async () => {
      mockedDraftAPI.deleteDraft.mockRejectedValue(httpError())
      await deleteOne()
      expect(toastError).not.toHaveBeenCalled()
    })
  })

  it('counts ingredients and steps, not section labels', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([
      makeDraft({
        ingredients: [
          { label: 'Broth', id: 'l1' },
          { parsedIngredient: {}, ingredientData: null, id: 'i1' },
          { label: 'Noodles', id: 'l2' },
          { parsedIngredient: {}, ingredientData: null, id: 'i2' },
        ] as RecipeDraftType['ingredients'],
        instructions: [
          { label: 'Prep', id: 'l3' },
          { content: 'Chop', index: 1, id: 's1' },
        ],
      }),
    ])
    renderAt(<Drafts />)
    expect(await screen.findByText('2 ingredients · 1 step')).toBeInTheDocument()
  })

  it('falls back to "Untitled draft" when a draft has no title', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([
      makeDraft({ _id: 'd2', title: '' }),
    ])
    renderAt(<Drafts />)
    expect(await screen.findByText('Untitled draft')).toBeInTheDocument()
  })
})
