import React from 'react'
import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

vi.mock('react-hot-toast', () => {
  const toast = { success: vi.fn(), error: vi.fn() }
  return { toast, default: toast }
})

vi.mock('src/api/recipes', () => ({
  default: { addRecipe: vi.fn(), buildNutritionIngredients: () => [] },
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

vi.mock(
  'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer',
  () => ({
    default: ({ setIngredients, setText }: any) => (
      <>
        <button
          onClick={() =>
            setIngredients((prev: any[]) => [...prev, { label: 'Typed early', id: 'typed' }])
          }
        >
          Add a row
        </button>
        <button onClick={() => setText('1 egg')}>Type in the add box</button>
      </>
    ),
  })
)
vi.mock('src/pages/AddRecipe/Instructions/InstructionsContainer', () => ({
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
  screen.getByLabelText('Recipe name')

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

afterEach(() => {
  vi.useRealTimers()
})

describe('drafts menu on the create page', () => {
  const daysAgo = (n: number) => String(Date.now() - n * 86_400_000)
  const stew = makeDraft({ _id: 'd-stew', title: 'Stew', updatedAt: daysAgo(0) })
  const chili = makeDraft({ _id: 'd-chili', title: ' ', updatedAt: daysAgo(400) })
  const openMenu = async (name: string) => {
    fireEvent.click(await screen.findByRole('button', { name }))
  }

  it('shows nothing without drafts, or when the only one is already open', async () => {
    const { unmount } = renderAt(<AddRecipe />)
    await waitFor(() => expect(mockedDraftAPI.listDrafts).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /draft/ })).toBeNull()
    unmount()

    mockedDraftAPI.listDrafts.mockResolvedValue([stew])
    mockedDraftAPI.getDraft.mockResolvedValue(stew)
    renderAt(<AddRecipe />, '/add-recipe?draftId=d-stew')
    await waitFor(() => expect(titleField()).toHaveValue('Stew'))
    expect(screen.queryByRole('button', { name: /draft/ })).toBeNull()
  })

  it('lists drafts by name and day, and opens one at once from a blank form', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([stew, chili])
    renderAt(<AddRecipe />)
    await openMenu('2 drafts')
    expect(screen.getByRole('link', { name: 'Stew Today' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'All drafts' })).toHaveAttribute(
      'href',
      '/account/drafts'
    )
    fireEvent.click(screen.getByRole('link', { name: /^Untitled draft \w+ \d+, \d{4}$/ }))
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/add-recipe?draftId=d-chili'))
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
  })

  it('shows five at most, with the open one first and not a link', async () => {
    const many = Array.from({ length: 8 }, (_, i) => makeDraft({ _id: `d${i}`, title: `Soup ${i}` }))
    mockedDraftAPI.listDrafts.mockResolvedValue(many)
    mockedDraftAPI.getDraft.mockResolvedValue(many[3])
    renderAt(<AddRecipe />, '/add-recipe?draftId=d3')
    await waitFor(() => expect(titleField()).toHaveValue('Soup 3'))
    await openMenu('8 drafts')
    const rows = screen.getAllByRole('listitem').map(row => row.textContent)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toBe('Soup 3 Open now')
    expect(screen.queryByRole('link', { name: /Soup 3/ })).toBeNull()
    fireEvent.change(titleField(), { target: { value: '' } })
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Untitled draft')
  })

  it('closes on Escape and puts focus back on the button', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([stew])
    renderAt(<AddRecipe />)
    await openMenu('1 draft')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: /Stew/ })).toBeNull()
    expect(screen.getByRole('button', { name: '1 draft' })).toHaveFocus()
  })

  it('saves what was just typed before it opens another draft', async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([stew])
    let finishSave = (_: RecipeDraftType) => {}
    mockedDraftAPI.createDraft.mockReturnValue(
      new Promise(resolve => {
        finishSave = resolve
      })
    )
    renderAt(<AddRecipe />)
    fireEvent.change(titleField(), { target: { value: 'Half typed' } })
    await openMenu('1 draft')
    fireEvent.click(screen.getByRole('link', { name: /Stew/ }))
    await waitFor(() =>
      expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Half typed' })
      )
    )
    expect(navigateFn).not.toHaveBeenCalled()
    await act(async () => finishSave(makeDraft({ _id: 'd-new', title: 'Half typed' })))
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/add-recipe?draftId=d-stew'))
  })

  it("keeps the recipe open when it can't be saved", async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockedDraftAPI.listDrafts.mockResolvedValue([stew])
    mockedDraftAPI.createDraft.mockRejectedValue(new Error('down'))
    renderAt(<AddRecipe />)
    fireEvent.change(titleField(), { target: { value: 'Half typed' } })
    await openMenu('1 draft')
    fireEvent.click(screen.getByRole('link', { name: /Stew/ }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/still open/)))
    await openMenu('1 draft')
    fireEvent.click(screen.getByRole('link', { name: 'All drafts' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(2))
    expect(navigateFn).not.toHaveBeenCalled()
    expect(titleField()).toHaveValue('Half typed')
    consoleError.mockRestore()
  })

  it("can't switch while the open draft is still loading", async () => {
    let load = (_: RecipeDraftType) => {}
    mockedDraftAPI.getDraft.mockReturnValue(
      new Promise(resolve => {
        load = resolve
      })
    )
    mockedDraftAPI.listDrafts.mockResolvedValue([stew, chili])
    renderAt(<AddRecipe />, '/add-recipe?draftId=d-stew')
    expect(await screen.findByRole('button', { name: '2 drafts' })).toBeDisabled()
    await act(async () => load(stew))
    expect(screen.getByRole('button', { name: '2 drafts' })).toBeEnabled()
  })

  it("doesn't pull the author back if they left while it saved", async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([stew])
    let finishSave = (_: RecipeDraftType) => {}
    mockedDraftAPI.createDraft.mockReturnValue(
      new Promise(resolve => {
        finishSave = resolve
      })
    )
    const { unmount } = renderAt(<AddRecipe />)
    fireEvent.change(titleField(), { target: { value: 'Half typed' } })
    await openMenu('1 draft')
    fireEvent.click(screen.getByRole('link', { name: /Stew/ }))
    await waitFor(() => expect(mockedDraftAPI.createDraft).toHaveBeenCalled())
    unmount()
    await act(async () => {
      finishSave(makeDraft({ _id: 'd-new' }))
      await new Promise(resolve => setTimeout(resolve, 300))
    })
    expect(navigateFn).not.toHaveBeenCalled()
  })
})

describe('a new recipe while a draft is open', () => {
  // What "Create Recipe" in the nav does, and Back to a blank create page.
  const Harness: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    return (
      <>
        <button onClick={() => setSearchParams({})}>Create Recipe</button>
        <output>{searchParams.get('draftId')}</output>
        <AddRecipe />
      </>
    )
  }

  it('starts blank, with the open draft saved first and left alone after', async () => {
    renderAt(<Harness />, '/add-recipe?draftId=draft-1')
    await waitFor(() => expect(titleField()).toHaveValue('Resumed Recipe'))
    fireEvent.change(titleField(), { target: { value: 'Old, edited' } })
    fireEvent.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(titleField()).toHaveValue(''))
    await waitFor(() => expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1))
    expect(mockedDraftAPI.updateDraft.mock.calls[0][1]).toMatchObject({ title: 'Old, edited' })

    fireEvent.change(titleField(), { target: { value: 'Brand new' } })
    await waitFor(
      () =>
        expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Brand new' })
        ),
      { timeout: 3000 }
    )
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    expect(mockedDraftAPI.deleteDraft).not.toHaveBeenCalled()
  })

  it('starts blank from a draft first saved on this visit too', async () => {
    mockedDraftAPI.createDraft.mockResolvedValue(makeDraft({ _id: 'd-new', title: 'First' }))
    renderAt(<Harness />)
    fireEvent.change(titleField(), { target: { value: 'First' } })
    await screen.findByText('d-new', {}, { timeout: 3000 })
    expect(titleField()).toHaveValue('First')
    fireEvent.click(screen.getByText('Create Recipe'))
    await waitFor(() => expect(titleField()).toHaveValue(''))
  })
})

describe('a draft with everything cleared', () => {
  const clearTitle = async () => {
    await waitFor(() => expect(titleField()).toHaveValue('Resumed Recipe'))
    fireEvent.change(titleField(), { target: { value: '' } })
  }
  const SAVED = { timeout: 3000 }

  it('is deleted, and typing again starts a new one', async () => {
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await clearTitle()
    await waitFor(() => expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('draft-1'), SAVED)
    // Saved first: the server refuses that if another tab has changed the draft.
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Draft saved')).toBeNull()
    fireEvent.change(titleField(), { target: { value: 'Second try' } })
    await waitFor(
      () =>
        expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Second try' })
        ),
      SAVED
    )
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1)
  })

  it('saves the same title typed again after it was cleared mid-save', async () => {
    let finishSave = (_: RecipeDraftType) => {}
    mockedDraftAPI.updateDraft.mockReturnValueOnce(
      new Promise(resolve => {
        finishSave = resolve
      })
    )
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await waitFor(() => expect(titleField()).toHaveValue('Resumed Recipe'))
    fireEvent.change(titleField(), { target: { value: 'Soup' } })
    await waitFor(() => expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(1), SAVED)
    fireEvent.change(titleField(), { target: { value: '' } })
    await act(async () => finishSave(makeDraft({ title: 'Soup' })))
    await waitFor(() => expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('draft-1'), SAVED)
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledTimes(2)
    fireEvent.change(titleField(), { target: { value: 'Soup' } })
    await waitFor(
      () =>
        expect(mockedDraftAPI.createDraft).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Soup' })
        ),
      SAVED
    )
  })

  it('is kept when another tab has changed it', async () => {
    mockedDraftAPI.updateDraft.mockRejectedValue(
      new AxiosError('conflict', '409', undefined, undefined, {
        status: 409,
        data: { code: 'DRAFT_CONFLICT', error: 'Changed elsewhere' },
      } as AxiosResponse)
    )
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await clearTitle()
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Changed elsewhere'), SAVED)
    expect(mockedDraftAPI.deleteDraft).not.toHaveBeenCalled()
  })

  it('is kept while anything else is in it', async () => {
    mockedDraftAPI.getDraft.mockResolvedValue(makeDraft({ servings: 4 }))
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await clearTitle()
    await waitFor(() => expect(mockedDraftAPI.updateDraft).toHaveBeenCalled(), SAVED)
    await screen.findByText('Draft saved')
    expect(mockedDraftAPI.deleteDraft).not.toHaveBeenCalled()
  })

  it("is deleted when the author leaves at once, and doesn't count as saved", async () => {
    const { unmount } = renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await clearTitle()
    unmount()
    await waitFor(() => expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('draft-1'))
    await act(async () => {})
    expect(toast.success).not.toHaveBeenCalled()
  })

  it("doesn't stop the author opening another draft", async () => {
    mockedDraftAPI.listDrafts.mockResolvedValue([
      makeDraft(),
      makeDraft({ _id: 'd-stew', title: 'Stew' }),
    ])
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    await clearTitle()
    fireEvent.click(screen.getByRole('button', { name: '2 drafts' }))
    fireEvent.click(screen.getByRole('link', { name: /Stew/ }))
    await waitFor(() => expect(navigateFn).toHaveBeenCalledWith('/add-recipe?draftId=d-stew'))
    expect(mockedDraftAPI.deleteDraft).toHaveBeenCalledWith('draft-1')
    expect(toastError).not.toHaveBeenCalled()
  })
})

describe('AddRecipe draft autosave', () => {
  it('re-hydrates when the draft id changes in-place (drafts menu, no remount)', async () => {
    // The drafts menu navigates to /add-recipe?draftId=… while AddRecipe is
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
        screen.getByLabelText('Recipe name')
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
        screen.getByLabelText('Recipe name')
      ).toHaveValue('Leftover Stew')
    )
    // Resuming alone must not create a brand-new draft.
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    // Drafts don't persist the image, so resuming prompts the user to re-add it.
    expect(
      screen.getByText(/Drafts don't keep the photo/i)
    ).toBeInTheDocument()
  })

  it('keeps a row added while the draft was loading, and every row already in the draft', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answer!: (draft: RecipeDraftType) => void
    mockedDraftAPI.getDraft.mockReturnValue(
      new Promise(resolve => {
        answer = resolve
      })
    )
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    fireEvent.click(screen.getByText('Add a row'))

    await act(async () => {
      answer(makeDraft({ ingredients: [{ label: 'Chicken', id: 'a' }, { label: 'Rice', id: 'b' }] }))
    })
    expect(titleField()).toHaveValue('Resumed Recipe')

    // The draft doesn't have the new row yet, so it's saved without another edit.
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledWith(
      'draft-1',
      expect.objectContaining({
        title: 'Resumed Recipe',
        ingredients: [
          { label: 'Chicken', id: 'a' },
          { label: 'Rice', id: 'b' },
          { label: 'Typed early', id: 'typed' },
        ],
      }),
      '2000'
    )
  })

  it('saves text typed in an add box while the draft was loading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answer!: (draft: RecipeDraftType) => void
    mockedDraftAPI.getDraft.mockReturnValue(new Promise(resolve => (answer = resolve)))
    renderAt(<AddRecipe />, '/add-recipe?draftId=draft-1')
    fireEvent.click(screen.getByText('Type in the add box'))
    await act(async () => answer(makeDraft()))
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(mockedDraftAPI.updateDraft).toHaveBeenCalledWith(
      'draft-1',
      expect.objectContaining({
        ingredients: [
          expect.objectContaining({
            parsedIngredient: expect.objectContaining({ originalIngredientString: '1 egg' }),
          }),
        ],
      }),
      '2000'
    )
  })

  it('on a transient load error keeps the draftId and does NOT start a duplicate (finding #3)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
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
      screen.getByLabelText('Recipe name')
    ).not.toBeVisible()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1700)
    })
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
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
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mockedDraftAPI.getDraft.mockRejectedValueOnce(fail)
      mockedDraftAPI.createDraft.mockResolvedValue(makeDraft({ _id: 'new' }))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderAt(<Harness />, '/add-recipe?draftId=old')
      await screen.findByText('Couldn’t load your draft')
      await user.click(screen.getByText('new recipe'))
      await user.type(titleField(), 'New')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600)
      })
      await screen.findByText('Draft saved')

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
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600)
      })
      await waitFor(() =>
        expect(mockedDraftAPI.updateDraft).toHaveBeenCalledWith(
          'new',
          expect.objectContaining({ title: 'Newer' }),
          expect.anything()
        )
      )
      expect(
        mockedDraftAPI.updateDraft.mock.calls.filter(([id]) => id === 'old')
      ).toEqual([])
    })

    it('saves a new recipe started while a draft was still loading', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mockedDraftAPI.getDraft.mockReturnValue(new Promise(() => {}))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderAt(<Harness />, '/add-recipe?draftId=old')
      await user.click(screen.getByText('new recipe'))
      await user.type(titleField(), 'Soup')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600)
      })
      await waitFor(() =>
        expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
      )
    })
  })

  it('on a 404 load error clears the draftId and lets a fresh draft start (finding #3)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockedDraftAPI.getDraft.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderAt(<AddRecipe />, '/add-recipe?draftId=gone')
    await waitFor(() =>
      expect(mockedDraftAPI.getDraft).toHaveBeenCalledWith('gone')
    )
    // The stale id is dropped, so typing starts a brand-new draft.
    await user.type(
      screen.getByLabelText('Recipe name'),
      'Soup'
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600)
    })
    await waitFor(() =>
      expect(mockedDraftAPI.createDraft).toHaveBeenCalledTimes(1)
    )
  })

  it('tells the user their work was kept when they leave the page', async () => {
    const user = userEvent.setup()
    const { unmount } = renderAt(<AddRecipe />)
    await user.type(titleField(), 'Soup')
    unmount()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Draft saved.'))
  })

  it('shows an error, not "Draft saved", when nothing was saved (finding #5)', async () => {
    // createDraft resolves null when the request never went out.
    mockedDraftAPI.createDraft.mockResolvedValue(null)
    const user = userEvent.setup()
    renderAt(<AddRecipe />)
    await user.type(titleField(), 'Soup')
    expect(
      await screen.findByText("Couldn't save draft", {}, { timeout: 3000 })
    ).toBeInTheDocument()
    expect(screen.queryByText('Draft saved')).toBeNull()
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
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { unmount } = renderAt(<AddRecipe initialRecipe={recipe} />)
    // Let any debounce window pass while the editor is open.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1700)
    })
    // Leaving the editor (cancel/navigation) triggers the unmount flush.
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(mockedDraftAPI.createDraft).not.toHaveBeenCalled()
    expect(mockedDraftAPI.updateDraft).not.toHaveBeenCalled()
  })
})

describe('Drafts tab', () => {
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
  })
})
