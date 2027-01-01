import React, { useState } from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IngredientsContainer from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import RecipeAPI from 'src/api/recipes'
import { toast } from 'react-hot-toast'
import {
  IngredientEnrichTimeoutError,
  IngredientStatus,
  withIngredientStatus,
  withTimeout,
} from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'

vi.mock('src/api/recipes', () => ({
  default: { getIngredientData: vi.fn() },
  INGREDIENT_RATE_LIMIT_CODE: 'RATE_LIMITED',
  INGREDIENT_DAILY_LIMIT_CODE: 'DAILY_QUOTA_EXCEEDED',
}))

vi.mock('src/api/auth', () => ({
  default: { getUID: vi.fn().mockReturnValue(null) },
}))

vi.mock('react-hot-toast', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

// Pass-through by default so the timeout doesn't actually run against real time;
// the timeout-handling test overrides it to reject with a timeout error. The
// real IngredientEnrichTimeoutError class is preserved for `instanceof` checks.
vi.mock(
  'src/pages/AddRecipe/Ingredients/ingredientEnrichment',
  async importOriginal => {
    const actual = await importOriginal<
      typeof import('src/pages/AddRecipe/Ingredients/ingredientEnrichment')
    >()
    return { ...actual, withTimeout: vi.fn((p: Promise<unknown>) => p) }
  }
)

// DnD renders nothing in jsdom — render children directly.
vi.mock('src/pages/AddRecipe/Dnd', () => ({
  DndContext: ({ children }: any) => <div>{children}</div>,
  Drag: ({ children }: any) => <div>{children}</div>,
  Drop: ({ children }: any) => <div>{children}</div>,
}))

// Local, synchronous parse (the real one is a library fn) — echo the input so
// the optimistic row text is predictable.
vi.mock('@jclind/ingredient-parser', () => ({
  UNITS: [],
  parse: () => ({ ingredient: { descriptors: [] }, containerSize: null }),
  parseIngredientString: (val: string) => ({
    ingredient: 'flour',
    quantity: 2,
    unit: 'cups',
    comment: null,
    originalIngredientString: val,
  }),
}))

vi.mock('src/pages/AddRecipe/AddLabel/AddLabel', () => ({ default: () => null }))

const mockGetIngredientData = RecipeAPI.getIngredientData as ReturnType<typeof vi.fn>
const mockToastError = toast.error as ReturnType<typeof vi.fn>
const mockWithTimeout = withTimeout as ReturnType<typeof vi.fn>

const PLACEHOLDER = 'e.g. 2 cups rice, press Enter'

// A successful enrichment payload (price + image).
const enriched = (original: string) => ({
  parsedIngredient: {
    ingredient: 'flour',
    quantity: 2,
    unit: 'cups',
    comment: null,
    originalIngredientString: original,
  },
  ingredientData: {
    totalPriceUSACents: 300,
    imagePath: 'https://img.test/flour.png',
  },
  id: 'server-generated-id',
})

const errorVariant = (original: string) => ({
  error: { message: 'not found' },
  parsedIngredient: {
    ingredient: 'flour',
    quantity: 2,
    unit: 'cups',
    comment: null,
    originalIngredientString: original,
  },
  ingredientData: null,
  id: 'server-id',
})

// Mirrors the real wiring: the enrichment-status map is owned by useRecipeForm
// and passed down, so the wrapper hosts it the same way.
let currentRows: any[] = []
const Wrapper = () => {
  const [ingredients, setIngredients] = useState<any[]>([])
  currentRows = ingredients
  const [statusById, setStatusById] = useState<Record<string, IngredientStatus>>(
    {}
  )
  return (
    <IngredientsContainer
      ingredients={ingredients}
      setIngredients={setIngredients}
      statusById={statusById}
      setItemStatus={(id, status) =>
        setStatusById(prev => withIngredientStatus(prev, id, status))
      }
    />
  )
}

const addIngredient = async (
  user: ReturnType<typeof userEvent.setup>,
  val: string
) => {
  await user.type(screen.getByPlaceholderText(PLACEHOLDER), `${val}{enter}`)
}

// The enriched row price and the footer subtotal both render "$3.00"; assert on
// the row's `.ingr-price` element specifically.
const rowPriceText = () =>
  document.querySelector('.ingr-price')?.textContent ?? ''

beforeEach(() => {
  mockGetIngredientData.mockReset()
  mockToastError.mockReset()
  mockWithTimeout.mockReset()
  mockWithTimeout.mockImplementation((p: Promise<unknown>) => p)
})

describe('IngredientsContainer — optimistic add', () => {
  it('shows the ingredient immediately, then reconciles price when enrichment returns', async () => {
    const user = userEvent.setup()
    // A deferred enrichment we resolve manually, so we can observe the
    // optimistic (pre-response) state.
    let resolve!: (v: any) => void
    mockGetIngredientData.mockReturnValue(new Promise(r => (resolve = r)))

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    // Optimistic: the row text is on screen before enrichment resolves, and no
    // price yet (it's still loading).
    expect(screen.getByText('flour')).toBeInTheDocument()
    expect(rowPriceText()).not.toContain('$3.00')

    // Reconcile.
    await act(async () => {
      resolve(enriched('2 cups flour'))
    })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(mockToastError).not.toHaveBeenCalled()
  })

  it('retrying an errored row re-runs enrichment and clears the error on success', async () => {
    const user = userEvent.setup()
    mockGetIngredientData
      .mockResolvedValueOnce(errorVariant('2 cups flour'))
      .mockResolvedValueOnce(enriched('2 cups flour'))

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    const retry = await screen.findByLabelText('Retry ingredient lookup')
    await user.click(retry)

    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
    expect(mockGetIngredientData).toHaveBeenCalledTimes(2)
  })
})

describe('IngredientsContainer — row removed while its lookup is in flight', () => {
  it('a late failure for a removed row neither toasts nor resurrects its status', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockReturnValue(new Promise(() => {}))
    // A timeout we trigger manually, after the row is gone.
    let rejectEnrichment!: (err: unknown) => void
    mockWithTimeout.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectEnrichment = reject
      })
    )

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    expect(screen.getByText('flour')).toBeInTheDocument()

    await user.click(screen.getByLabelText('Remove ingredient'))
    expect(screen.queryByText('flour')).toBeNull()

    // The abandoned lookup now fails — for a row that no longer exists. It
    // must not toast about it or write an error status for the gone id.
    await act(async () => {
      rejectEnrichment(new IngredientEnrichTimeoutError(12000))
    })
    expect(mockToastError).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
  })
})

describe('IngredientsContainer — row edited while its add lookup is in flight', () => {
  // Adds a row whose lookup hangs, edits it to something else (which looks up
  // right away), then hands back the first lookup's resolve and reject.
  const editDuringAddLookup = async () => {
    const user = userEvent.setup()
    let resolveAdd!: (v: any) => void
    let rejectAdd!: (err: unknown) => void
    mockGetIngredientData
      .mockReturnValueOnce(
        new Promise((resolve, reject) => {
          resolveAdd = resolve
          rejectAdd = reject
        })
      )
      .mockResolvedValueOnce({
        ...enriched('1 egg'),
        ingredientData: { totalPriceUSACents: 25, imagePath: '' },
      })

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await user.click(document.querySelector('.item-btn') as HTMLElement)
    const input = document.querySelector('.edit-input input') as HTMLInputElement
    await user.clear(input)
    await user.type(input, '1 egg{enter}')
    await waitFor(() => expect(rowPriceText()).toBe('$0.25'))
    return { resolveAdd, rejectAdd }
  }

  it('a late result does not overwrite the edit', async () => {
    const { resolveAdd } = await editDuringAddLookup()
    await act(async () => resolveAdd(enriched('2 cups flour')))
    expect(rowPriceText()).toBe('$0.25')
  })

  it('a late failure does not mark the edited row or toast', async () => {
    const { rejectAdd } = await editDuringAddLookup()
    await act(async () => rejectAdd(new IngredientEnrichTimeoutError(12000)))
    expect(mockToastError).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
    expect(rowPriceText()).toBe('$0.25')
  })
})

describe('IngredientsContainer — rate limited (B3)', () => {
  const rateLimitedVariant = (original: string, retryAt: number) => ({
    error: {
      message: 'Too many ingredient lookups — wait 30s and retry.',
      code: 'RATE_LIMITED',
      retryAt,
    },
    parsedIngredient: {
      ingredient: 'flour',
      quantity: 2,
      unit: 'cups',
      comment: null,
      originalIngredientString: original,
    },
    ingredientData: null,
    id: 'server-id',
  })

  it('toasts an honest wait message and disables retry while cooling down', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(
      rateLimitedVariant('2 cups flour', Date.now() + 30_000)
    )

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(1))
    expect(mockToastError.mock.calls[0][0]).toMatch(/lookup limit/i)

    const retry = await screen.findByLabelText('Retry ingredient lookup')
    expect(retry).toBeDisabled()
    await user.click(retry)
    expect(mockGetIngredientData).toHaveBeenCalledTimes(1)
  })

  it('re-enables retry once retryAt has already passed', async () => {
    const user = userEvent.setup()
    // retryAt already in the past — the cooldown effect should not disable it.
    mockGetIngredientData.mockResolvedValue(
      rateLimitedVariant('2 cups flour', Date.now() - 1000)
    )

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    const retry = await screen.findByLabelText('Retry ingredient lookup')
    expect(retry).not.toBeDisabled()
  })
})

describe('IngredientsContainer — price confidence on the row', () => {
  const priced = (data: Record<string, unknown> | null) => ({
    ...enriched('2 cups flour'),
    ingredientData: data,
  })

  const addAndSettle = async (data: Record<string, unknown> | null) => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(priced(data))
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await waitFor(() => expect(screen.getByText('flour')).toBeInTheDocument())
  }

  it('never renders $0.00 for a row whose price is null', async () => {
    // Number(null) is 0, so a naive coercion would show a confident "$0.00"
    // for a row that has no price at all.
    await addAndSettle({ totalPriceUSACents: null, name: 'salsa' })
    await waitFor(() => expect(rowPriceText()).toContain('add price'))
    expect(rowPriceText()).not.toContain('$0.00')
  })

  it('does not mark the subtotal partial for a free row', async () => {
    // A free row is priced, so the total is complete. Reading "cents is 0" as
    // "no price" would stamp an honest subtotal as partial.
    const user = userEvent.setup()
    mockGetIngredientData
      .mockResolvedValueOnce(priced({ totalPriceUSACents: 300 }))
      .mockResolvedValueOnce(
        priced({
          totalPriceUSACents: 0,
          priceBasis: 'free',
          priceConfidence: 'high',
          name: 'water',
        })
      )
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await addIngredient(user, '1 cup water')

    await waitFor(() =>
      expect(document.querySelectorAll('.ingr-price')).toHaveLength(2)
    )
    const subtotal = document.querySelector('.ingredients-subtotal')
    expect(subtotal?.textContent).toContain('$3.00')
    expect(subtotal?.textContent).not.toContain('partial')
  })

  it('marks the subtotal partial when a row contributes no price', async () => {
    // The footer used to state a confident total while silently excluding rows
    // that carry no price — the same defect as the row-level one, a level up.
    // Needs a mixed list: with nothing priced the subtotal is hidden entirely.
    const user = userEvent.setup()
    mockGetIngredientData
      .mockResolvedValueOnce(priced({ totalPriceUSACents: 300 }))
      .mockResolvedValueOnce(priced({ totalPriceUSACents: undefined, name: 'salsa' }))
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await addIngredient(user, '2 cups salsa')

    await waitFor(() =>
      expect(document.querySelector('.ingr-price.none')).not.toBeNull()
    )
    const subtotal = document.querySelector('.ingredients-subtotal')
    expect(subtotal?.textContent).toContain('$3.00')
    expect(subtotal?.textContent).toContain('partial')
  })
})

describe('IngredientsContainer — author-entered price', () => {
  const priced = (data: Record<string, unknown>) => ({
    ...enriched('2 cups flour'),
    ingredientData: { name: 'flour', ...data },
  })

  const addUnpriced = async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(priced({ totalPriceUSACents: undefined }))
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    const button = await screen.findByRole('button', {
      name: 'Add a price for 2 cups flour',
    })
    return { user, button }
  }

  it('saves a typed price on Enter and counts it in the subtotal', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    const input = screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' })
    expect(input).toHaveFocus()
    await user.type(input, '$1.25{enter}')

    await waitFor(() => expect(document.querySelector('.ingr-price.author')).not.toBeNull())
    expect(rowPriceText()).toBe('$1.25')
    const subtotal = document.querySelector('.ingredients-subtotal')
    expect(subtotal?.textContent).toContain('$1.25')
    expect(subtotal?.textContent).not.toContain('partial')
  })

  it.each([
    ['saving with Enter', '1.25{enter}', '$1.25'],
    ['canceling with Escape', '1.25{escape}', 'add price'],
  ])('puts focus back on the price after %s', async (_name, keys, shown) => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.keyboard(keys)

    await waitFor(() => expect(rowPriceText()).toBe(shown))
    expect(document.querySelector('.ingr-price')).toHaveFocus()
  })

  it('leaves focus where a click moved it', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.keyboard('1.25')
    const add = document.querySelector('input[placeholder="e.g. 2 cups rice, press Enter"]') as HTMLElement
    await user.click(add)

    await waitFor(() => expect(rowPriceText()).toBe('$1.25'))
    expect(add).toHaveFocus()
  })

  it('keeps an estimate when the same price is typed another way', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(
      priced({ totalPriceUSACents: 300, priceBasis: 'gram', priceConfidence: 'low' })
    )
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await user.click(await screen.findByRole('button', { name: /\$3\.00 for 2 cups flour/ }))
    await user.keyboard('3{enter}')

    await waitFor(() => expect(document.querySelector('.ingr-price.estimate')).not.toBeNull())
    expect(currentRows[0].ingredientData).toMatchObject({ priceBasis: 'gram' })
  })

  const addNotFound = async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(errorVariant('1 tbsp chamomile'))
    render(<Wrapper />)
    await addIngredient(user, '1 tbsp chamomile')
    const button = await screen.findByRole('button', {
      name: 'Add a price for 1 tbsp chamomile',
    })
    return { user, button }
  }

  it('prices a row whose lookup found nothing, which settles the row', async () => {
    const { user, button } = await addNotFound()
    expect(screen.getByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    await user.click(button)
    await user.type(
      screen.getByRole('textbox', { name: 'Price in dollars for 1 tbsp chamomile' }),
      '0.40{enter}'
    )

    await waitFor(() => expect(rowPriceText()).toBe('$0.40'))
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
    expect(document.querySelector('.ingredient-row.errored')).toBeNull()
    // What gets saved: the server needs a name, and drops a price it can't read.
    expect(currentRows).toEqual([
      {
        id: expect.any(String),
        parsedIngredient: expect.objectContaining({
          originalIngredientString: '1 tbsp chamomile',
        }),
        ingredientData: {
          name: 'flour',
          totalPriceUSACents: 40,
          priceBasis: 'author',
          priceConfidence: 'high',
        },
      },
    ])
    expect(document.querySelector('.ingredients-subtotal')?.textContent).not.toContain('partial')
  })

  it('brings the retry back when a not-found row has its price cleared', async () => {
    const { user, button } = await addNotFound()
    await user.click(button)
    await user.keyboard('0.40{enter}')
    await user.click(await screen.findByRole('button', { name: /\$0\.40 for 1 tbsp chamomile/ }))
    await user.clear(screen.getByRole('textbox', { name: /Price in dollars/ }))
    await user.keyboard('{enter}')

    expect(await screen.findByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    expect(rowPriceText()).toBe('add price')
    expect(currentRows[0].ingredientData).toBeNull()
  })

  it('shows the new text, the retry and the price button when an edit times out', async () => {
    const { user } = await addUnpriced()
    mockWithTimeout.mockRejectedValueOnce(new IngredientEnrichTimeoutError(12_000))
    await user.click(document.querySelector('.item-btn') as HTMLElement)
    await user.keyboard(' and more{enter}')

    expect(await screen.findByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add a price for .* and more/ })).toBeInTheDocument()
    expect(currentRows[0]).toMatchObject({
      parsedIngredient: { originalIngredientString: expect.stringContaining(' and more') },
      ingredientData: null,
    })
  })

  it('leaves the row errored when the price field closes empty', async () => {
    const { user, button } = await addNotFound()
    await user.click(button)
    await user.keyboard('{enter}')

    expect(await screen.findByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    expect(rowPriceText()).toBe('add price')
  })

  // A row the lookup priced at $3.00, with the field open on it.
  const openEstimate = async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(
      priced({ totalPriceUSACents: 300, priceBasis: 'gram', priceConfidence: 'low' })
    )
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await user.click(
      await screen.findByRole('button', { name: /\$3\.00 for 2 cups flour, an estimate/ })
    )
    return { user, input: screen.getByRole('textbox', { name: /Price in dollars/ }) }
  }

  it('replaces an estimate, keeps it on the row, and puts it back when cleared', async () => {
    const { user, input } = await openEstimate()
    expect(input).toHaveValue('3.00')
    expect(screen.getByText('for 2 cups')).toBeInTheDocument()
    // The old price is selected, so typing replaces it.
    await user.keyboard('4.50{enter}')

    expect(rowPriceText()).toBe('$4.50')
    expect(document.querySelector('.ingredients-subtotal')?.textContent).toContain('$4.50')
    const estimate = { totalPriceUSACents: 300, priceBasis: 'gram', priceConfidence: 'low' }
    expect(currentRows[0].ingredientData).toEqual({
      name: 'flour',
      totalPriceUSACents: 450,
      priceBasis: 'author',
      priceConfidence: 'high',
      estimate,
    })

    // A second typed price must not become the estimate.
    await user.click(screen.getByRole('button', { name: /a price you entered/ }))
    await user.keyboard('5{enter}')
    await user.click(screen.getByRole('button', { name: /a price you entered/ }))
    await user.clear(screen.getByRole('textbox', { name: /Price in dollars/ }))
    expect(screen.getByPlaceholderText('3.00')).toBeInTheDocument()
    await user.keyboard('{enter}')

    expect(rowPriceText()).toBe('$3.00est')
    expect(currentRows[0].ingredientData).toEqual({ name: 'flour', ...estimate })
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
  })

  it.each([
    ['Enter', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{enter}')],
    ['a click away', (user: ReturnType<typeof userEvent.setup>) => user.click(document.body)],
    [
      'an empty field',
      (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Backspace}{enter}'),
    ],
  ])('leaves an untouched estimate an estimate after %s', async (_, close) => {
    const { user } = await openEstimate()
    await close(user)
    expect(rowPriceText()).toBe('$3.00est')
    expect(currentRows[0].ingredientData.priceBasis).toBe('gram')
  })

  const editRow = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await user.click(document.querySelector('.item-btn') as HTMLElement)
    const input = document.querySelector('.edit-input input') as HTMLInputElement
    await user.clear(input)
    await user.type(input, `${text}{enter}`)
  }

  it('scales a typed price when an edit changes only the amount', async () => {
    const { user } = await openEstimate()
    await user.keyboard('4{enter}')
    mockGetIngredientData.mockResolvedValue({
      ...enriched('3 cups flour'),
      parsedIngredient: { ...enriched('3 cups flour').parsedIngredient, quantity: 3 },
      ingredientData: { name: 'flour', totalPriceUSACents: 460 },
    })
    await editRow(user, '3 cups flour')

    await waitFor(() => expect(rowPriceText()).toBe('$6.00'))
    expect(currentRows[0].ingredientData.estimate).toEqual({ totalPriceUSACents: 460 })
  })

  it('keeps a typed price when the edit lookup fails, without an error on the row', async () => {
    const { user } = await openEstimate()
    await user.keyboard('4{enter}')
    mockGetIngredientData.mockResolvedValue(errorVariant('2 cups flour, sifted'))
    await editRow(user, '2 cups flour, sifted')

    await waitFor(() =>
      expect(currentRows[0].parsedIngredient.originalIngredientString).toBe('2 cups flour, sifted')
    )
    expect(rowPriceText()).toBe('$4.00')
    expect(currentRows[0]).not.toHaveProperty('error')
    expect(screen.queryByLabelText('Retry ingredient lookup')).toBeNull()
  })

  it('takes the new price when an edit changes the ingredient', async () => {
    const { user } = await openEstimate()
    await user.keyboard('4{enter}')
    mockGetIngredientData.mockResolvedValue({
      ...enriched('2 cups sugar'),
      parsedIngredient: { ...enriched('2 cups sugar').parsedIngredient, ingredient: 'sugar' },
      ingredientData: { name: 'sugar', totalPriceUSACents: 150 },
    })
    await editRow(user, '2 cups sugar')

    await waitFor(() => expect(rowPriceText()).toBe('$1.50'))
    expect(currentRows[0].ingredientData).toEqual({ name: 'sugar', totalPriceUSACents: 150 })
  })

  it('keeps a typed price through the retry after a timed-out edit', async () => {
    const { user } = await openEstimate()
    await user.keyboard('4{enter}')
    mockWithTimeout.mockRejectedValueOnce(new IngredientEnrichTimeoutError(12_000))
    await editRow(user, '9 cups flour')
    await user.click(await screen.findByLabelText('Retry ingredient lookup'))

    await waitFor(() => expect(rowPriceText()).toBe('$4.00'))
  })
})
