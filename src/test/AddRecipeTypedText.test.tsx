import React from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import AddRecipe from 'src/pages/AddRecipe/AddRecipe'
import RecipeAPI from 'src/api/recipes'
import { INGREDIENT_MAX_LENGTH } from 'src/util/recipeLimits'

// Text typed into an add box and never added used to vanish on publish. Now
// publishing adds it. Runs the real ingredient and step lists, in edit mode so
// the form starts out valid.

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { toast, default: toast }
})
vi.mock('src/api/recipes', () => ({
  default: { addRecipe: vi.fn(), editRecipe: vi.fn(), getIngredientData: vi.fn(), buildNutritionIngredients: () => [] },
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

const stepBox = () => screen.getByLabelText('Add steps')
const ingredientBox = () => screen.getByLabelText('Add ingredients')
const save = () => screen.getByRole('button', { name: 'Save changes' })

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

  it('saves with the typed step and ingredient in the lists', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.type(stepBox(), 'Serve warm')
    await user.click(save())
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().instructions).toEqual([
      expect.objectContaining({ content: 'Mix well', index: 1 }),
      expect.objectContaining({ content: 'Serve warm', index: 2 }),
    ])
    expect(savedData().ingredients).toHaveLength(2)
    // Its price came in before the save went out.
    expect(savedData().ingredients[1].ingredientData.totalPriceUSACents).toBe(80)
    expect(stepBox()).toHaveValue('')
  })

  it('locks the form while it waits for the new price, then asks when there is none', async () => {
    const user = userEvent.setup()
    let finishLookup = (_: unknown) => {}
    getIngredientData.mockReturnValue(new Promise(r => (finishLookup = r)))
    renderForm()
    const form = stepBox().closest('.cr-main')
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    // An edit made now could be missing from what's saved.
    await waitFor(() => expect(form).toHaveAttribute('inert'))
    expect(screen.getByRole('button', { name: 'Saving the recipe' })).toBeDisabled()

    finishLookup({
      parsedIngredient: parsed('1 cup milk', 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: null },
    })
    await user.click(await screen.findByRole('button', { name: 'Add prices' }))
    expect(form).not.toHaveAttribute('inert')
    expect(editRecipe).not.toHaveBeenCalled()
    // Straight to the box that's missing.
    await waitFor(() =>
      expect(screen.getByLabelText('Price in dollars for 1 cup milk')).toHaveFocus()
    )
  })

  it('the missing-price button skips a row that is still loading', async () => {
    const user = userEvent.setup()
    getIngredientData.mockImplementation((line: string) =>
      line.includes('milk')
        ? new Promise(() => {})
        : Promise.resolve({
            parsedIngredient: parsed(line, 'salt'),
            ingredientData: { name: 'salt', totalPriceUSACents: null },
          })
    )
    renderForm()
    await user.type(ingredientBox(), '1 cup milk{Enter}')
    await user.type(ingredientBox(), '1 tsp salt{Enter}')
    await user.click(await screen.findByRole('button', { name: '1 price missing' }))
    expect(screen.getByLabelText('Price in dollars for 1 tsp salt')).toHaveFocus()
  })

  it('"Save anyway" saves without the price', async () => {
    const user = userEvent.setup()
    getIngredientData.mockImplementation(async (line: string) => ({
      parsedIngredient: parsed(line, 'milk'),
      ingredientData: { name: 'milk', totalPriceUSACents: null },
    }))
    renderForm()
    await user.type(ingredientBox(), '1 cup milk')
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Save anyway' }))
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    expect(savedData().ingredients).toHaveLength(2)
  })

  it('gives focus back to the button when the save fails', async () => {
    const user = userEvent.setup()
    editRecipe.mockResolvedValue({ status: 'error', message: 'Try again' })
    renderForm()
    await user.type(stepBox(), 'Serve warm')
    await user.click(save())
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(save()).toHaveFocus())
    // The added step is kept for the next try.
    expect(screen.getByLabelText('Step 2')).toHaveValue('Serve warm')
  })

  it('does not save when the box refuses the text', async () => {
    const user = userEvent.setup()
    renderForm()
    const tooLong = 'a'.repeat(INGREDIENT_MAX_LENGTH + 1)
    await user.click(ingredientBox())
    await user.paste(tooLong)
    await user.click(save())
    expect(await screen.findByText(/This is over 200 characters/)).toBeInTheDocument()
    expect(ingredientBox()).toHaveValue(tooLong)
    expect(ingredientBox()).toHaveFocus()
    expect(editRecipe).not.toHaveBeenCalled()
  })

  it('ignores a box holding only spaces', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(stepBox(), '   ')
    await user.click(save())
    await waitFor(() => expect(editRecipe).toHaveBeenCalledTimes(1))
  })

  it('names every control on the form, each one differently', () => {
    renderForm()
    const controls = [...document.querySelectorAll('input, textarea, select')]
    const names = controls.map(c => c.getAttribute('aria-label') ?? (c as HTMLInputElement).labels?.[0]?.textContent)
    expect(names).not.toContain(undefined)
    expect(new Set(names).size).toBe(names.length)
  })
})
