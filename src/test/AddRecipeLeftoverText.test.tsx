import React from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent, { UserEvent } from '@testing-library/user-event'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import AddRecipe from 'src/pages/AddRecipe/AddRecipe'
import RecipeAPI from 'src/api/recipes'
import { INGREDIENT_MAX_LENGTH } from 'src/util/recipeLimits'

// Text typed into an add box and never added used to vanish on publish. Runs
// the real ingredient and instruction containers, in edit mode so the form
// starts out valid.

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { toast, default: toast }
})
vi.mock('src/api/recipes', () => ({
  default: { addRecipe: vi.fn(), editRecipe: vi.fn(), getIngredientData: vi.fn() },
  ADD_RECIPE_AUTH_ERROR: 'AUTH_ERROR',
  INGREDIENT_RATE_LIMIT_CODE: 'RATE_LIMITED',
  INGREDIENT_DAILY_LIMIT_CODE: 'DAILY_LIMIT',
}))
vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'test-uid' } }),
}))
vi.mock('src/api/drafts', () => ({ default: {}, DRAFT_LIMIT_CODE: 'DRAFT_LIMIT' }))
vi.mock('react-top-loading-bar', () => ({ default: () => null }))

const editRecipe = RecipeAPI.editRecipe as ReturnType<typeof vi.fn>
const getIngredientData = RecipeAPI.getIngredientData as ReturnType<typeof vi.fn>

const parsed = (line: string, ingredient: string) => ({
  ingredient,
  quantity: 2,
  unit: 'cups',
  comment: null,
  originalIngredientString: line,
})

const recipe: any = {
  _id: 'recipe-1',
  title: 'Pancakes',
  recipeImage: 'https://example.com/p.jpg',
  description: 'Fluffy',
  servings: 4,
  prepTime: 10,
  cookTime: 5,
  ingredients: [
    {
      id: 'ingr-1',
      parsedIngredient: parsed('2 cups flour', 'flour'),
      ingredientData: { name: 'flour', totalPriceUSACents: 120 },
    },
  ],
  instructions: [{ id: 'instr-1', content: 'Mix well', index: 1 }],
  cuisine: '',
  mealTypes: ['breakfast'],
  nutritionLabels: [],
}

const renderForm = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HelmetProvider>
        <MemoryRouter>
          <AddRecipe initialRecipe={recipe} />
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>
  )

const instructionBox = () =>
  screen.getByPlaceholderText('Add instruction for your recipe.')
const ingredientBox = () =>
  screen.getByPlaceholderText('Add ingredients to your recipe.')
const save = () => screen.getByRole('button', { name: 'Save Changes' })

const savedData = () => editRecipe.mock.calls[0][1]

describe('publishing with text left in an add box', () => {
  beforeAll(() => {
    HTMLElement.prototype.scrollTo = vi.fn() as any
    HTMLElement.prototype.scrollIntoView = vi.fn() as any
  })
  beforeEach(() => {
    editRecipe.mockReset()
    editRecipe.mockResolvedValue({ status: 'success', recipe })
    getIngredientData.mockReset()
    getIngredientData.mockImplementation(async (line: string) => ({
      parsedIngredient: parsed(line, 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: 80 },
    }))
  })

  it('asks first, showing the instruction that was typed', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    expect(await screen.findByText("You didn't add this")).toBeInTheDocument()
    // Numbered as the step it would become: the recipe has one.
    expect(screen.getByText('Serve warm').closest('li')).toHaveTextContent(
      'Step 2Serve warm'
    )
    expect(editRecipe).not.toHaveBeenCalled()
  })

  it('"Add and save" saves with the instruction in the list', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().instructions).toEqual([
      expect.objectContaining({ content: 'Mix well', index: 1 }),
      expect.objectContaining({ content: 'Serve warm', index: 2 }),
    ])
    expect(instructionBox()).toHaveValue('')
  })

  it('"Save without it" saves the rest and empties the box', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Save without it' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().instructions).toHaveLength(1)
    expect(instructionBox()).toHaveValue('')
  })

  it.each([
    ['"Go back"', (user: UserEvent) =>
      user.click(screen.getByRole('button', { name: 'Go back' }))],
    ['Escape', (user: UserEvent) => user.keyboard('{Escape}')],
  ])('%s goes to the box, with the text still in it', async (_, close) => {
    const user = userEvent.setup()
    renderForm()
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    await screen.findByText("You didn't add this")
    await close(user)
    await waitFor(() =>
      expect(screen.queryByText("You didn't add this")).not.toBeInTheDocument()
    )
    expect(instructionBox()).toHaveValue('Serve warm')
    expect(instructionBox()).toHaveFocus()
    expect(editRecipe).not.toHaveBeenCalled()
  })

  it('adding an ingredient after going back shows no "still loading" error', async () => {
    const user = userEvent.setup()
    let finishLookup = (_: unknown) => {}
    getIngredientData.mockReturnValue(new Promise(r => (finishLookup = r)))
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Go back' }))
    await user.type(ingredientBox(), '{Enter}')
    expect(ingredientBox()).toHaveValue('')
    expect(screen.queryByText(/still loading/i)).not.toBeInTheDocument()

    // Saving while the price is still loading is what the message is for.
    await user.click(save())
    expect(screen.getByText(/still loading/i)).toBeInTheDocument()
    expect(editRecipe).not.toHaveBeenCalled()
    finishLookup({
      parsedIngredient: parsed('1 cup milk', 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: 80 },
    })
    await waitFor(() =>
      expect(screen.queryByText(/still loading/i)).not.toBeInTheDocument()
    )
  })

  it('"Add and save" waits for the new ingredient\'s price', async () => {
    const user = userEvent.setup()
    let finishLookup = (_: unknown) => {}
    getIngredientData.mockReturnValue(new Promise(r => (finishLookup = r)))
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    expect(getIngredientData).toHaveBeenCalledWith('1 cup milk')
    expect(editRecipe).not.toHaveBeenCalled()
    // Busy, not an error, and a second click can't start another save.
    const busy = document.querySelector('.submit-btn')
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/still loading/i)).not.toBeInTheDocument()

    finishLookup({
      parsedIngredient: parsed('1 cup milk', 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: 80 },
    })
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().ingredients[1].ingredientData.totalPriceUSACents).toBe(80)
  })

  it('asks about the price when the added ingredient comes back without one', async () => {
    const user = userEvent.setup()
    getIngredientData.mockImplementation(async (line: string) => ({
      parsedIngredient: parsed(line, 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: null },
    }))
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    expect(await screen.findByText('1 ingredient has no price')).toBeInTheDocument()
    expect(editRecipe).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Save anyway' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().ingredients).toHaveLength(2)
  })

  it('locks the form while it waits for the price', async () => {
    const user = userEvent.setup()
    let finishLookup = (_: unknown) => {}
    getIngredientData.mockReturnValue(new Promise(r => (finishLookup = r)))
    renderForm()
    const form = instructionBox().closest('.container')
    expect(form).not.toHaveAttribute('inert')
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    // An edit made now could be missing from what's saved.
    expect(form).toHaveAttribute('inert')

    // No price, so it stops to ask. Going back unlocks the form.
    finishLookup({
      parsedIngredient: parsed('1 cup milk', 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: null },
    })
    await user.click(await screen.findByRole('button', { name: 'Add prices' }))
    expect(form).not.toHaveAttribute('inert')
    await waitFor(() => expect(save()).toHaveFocus())
    expect(editRecipe).not.toHaveBeenCalled()
  })

  it('gives focus back to the button when the save fails', async () => {
    const user = userEvent.setup()
    editRecipe.mockResolvedValue({ status: 'error', message: 'Try again' })
    renderForm()
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(save()).toHaveFocus())
    // The added step is kept for the next try.
    expect(screen.getAllByText('Serve warm').length).toBeGreaterThan(0)
  })

  it('does not save when the ingredient box refuses the text', async () => {
    const user = userEvent.setup()
    renderForm()
    const tooLong = 'a'.repeat(INGREDIENT_MAX_LENGTH + 1)
    await user.click(ingredientBox())
    await user.paste(tooLong)
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Add and save' }))
    expect(await screen.findByText(/An ingredient cannot exceed/)).toBeInTheDocument()
    expect(ingredientBox()).toHaveValue(tooLong)
    expect(ingredientBox()).toHaveFocus()
    expect(editRecipe).not.toHaveBeenCalled()
  })

  it('covers both boxes in one question', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.type(instructionBox(), 'Serve warm')
    await user.click(save())
    expect(await screen.findByText("You didn't add these")).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Save without them' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add and save' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().ingredients).toHaveLength(2)
    expect(savedData().instructions).toHaveLength(2)
  })

  it('ignores a box holding only spaces', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(instructionBox(), '   ')
    await user.click(save())
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
  })
})
