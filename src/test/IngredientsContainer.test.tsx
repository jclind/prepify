import React, { useState } from 'react'
import { vi } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IngredientsContainer from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import RecipeAPI from 'src/api/recipes'
import { toast } from 'react-hot-toast'
import { parseAuthorPrice } from 'src/pages/AddRecipe/Ingredients/IngredientItem'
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

const PLACEHOLDER = 'Add ingredients to your recipe.'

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
const Wrapper = () => {
  const [ingredients, setIngredients] = useState<any[]>([])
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

  it('marks the row errored (with a retry) when enrichment soft-fails, keeping the ingredient', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(errorVariant('2 cups flour'))

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    // Row is kept and flagged for retry; a soft-fail is shown inline (no toast).
    await waitFor(() =>
      expect(screen.getByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    )
    expect(screen.getByText('flour')).toBeInTheDocument()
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
  })

  it('ignores a click on the disabled retry — no re-call while still cooling down', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(
      rateLimitedVariant('2 cups flour', Date.now() + 30_000)
    )

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    const retry = await screen.findByLabelText('Retry ingredient lookup')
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

describe('IngredientsContainer: past the daily limit', () => {
  it('says to come back tomorrow, once for all rows, and leaves retry on', async () => {
    const user = userEvent.setup()
    const message = 'Ingredient lookups have reached today’s limit.'
    mockGetIngredientData.mockImplementation(async (original: string) => ({
      error: { message, code: 'DAILY_QUOTA_EXCEEDED' },
      parsedIngredient: {
        ingredient: original,
        quantity: 1,
        unit: null,
        comment: null,
        originalIngredientString: original,
      },
      ingredientData: null,
      id: 'server-id',
    }))

    render(<Wrapper />)
    await addIngredient(user, '1 egg')
    await addIngredient(user, '1 onion')

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(2))
    // The same id, so the second replaces the first on screen.
    for (const call of mockToastError.mock.calls) {
      expect(call).toEqual([message, { id: 'DAILY_QUOTA_EXCEEDED' }])
    }
    const retries = await screen.findAllByLabelText('Retry ingredient lookup')
    expect(retries).toHaveLength(2)
    retries.forEach(retry => {
      expect(retry).toBeEnabled()
      expect(retry).toHaveAttribute('title', expect.stringMatching(/tomorrow/))
    })
  })
})

describe('IngredientsContainer — enrichment timeout', () => {
  it('errors the row and toasts when the request times out', async () => {
    const user = userEvent.setup()
    // getIngredientData is called (and ignored); withTimeout rejects as if the
    // request hung past the wall clock.
    mockGetIngredientData.mockReturnValue(new Promise(() => {}))
    // Async throw so the rejected promise is created only when awaited by the
    // container (avoids an "unhandled rejection" from an eagerly-built reject).
    mockWithTimeout.mockImplementationOnce(async () => {
      throw new IngredientEnrichTimeoutError(12000)
    })

    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')

    // Optimistic row present, then flips to errored with a surfaced toast.
    expect(screen.getByText('flour')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByLabelText('Retry ingredient lookup')).toBeInTheDocument()
    )
    expect(mockToastError).toHaveBeenCalledTimes(1)
    expect(mockToastError.mock.calls[0][0]).toMatch(/too long/i)
  })
})

// Every per-ingredient price is an estimate, but they are not equally good, and
// until now the row rendered all of them identically. A mass measure converts
// to grams exactly; a volume measure goes through an average density that
// varies ±20%; a count multiplies a per-item price. The parser reports which it
// used, and since @jclind/ingredient-parser 2.1.0 it returns no price at all
// rather than guessing when a measure can't be priced honestly.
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

  it('renders an exact (mass-converted) price plainly, with no estimate marker', async () => {
    await addAndSettle({
      totalPriceUSACents: 300,
      priceBasis: 'gram',
      priceConfidence: 'high',
    })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(document.querySelector('.ingr-price.estimate')).toBeNull()
    expect(document.querySelector('.ingr-price .sr-only')).toBeNull()
  })

  it('marks a density-estimated price as an estimate, keeping the number', async () => {
    await addAndSettle({
      totalPriceUSACents: 300,
      priceBasis: 'gram',
      priceConfidence: 'low',
    })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(document.querySelector('.ingr-price.estimate')).not.toBeNull()
    // The visible "est" glyph is hidden from assistive tech and the explanation
    // is carried as real text, because `aria-label` on a role-less span isn't
    // honored — the badge used to announce as "est" with nothing behind it.
    expect(document.querySelector('.est')?.getAttribute('aria-hidden')).toBe(
      'true'
    )
    expect(document.querySelector('.ingr-price .sr-only')?.textContent).toMatch(
      /average density/i
    )
  })

  it('marks a per-item estimate too, and says so in the tooltip', async () => {
    await addAndSettle({
      totalPriceUSACents: 300,
      priceBasis: 'unit-estimate',
      priceConfidence: 'low',
    })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(document.querySelector('.ingr-price')?.getAttribute('title')).toMatch(
      /per-item price/i
    )
    expect(document.querySelector('.ingr-price .sr-only')?.textContent).toMatch(
      /per-item price/i
    )
  })

  it('prompts for a price when the parser declined to guess one', async () => {
    // The salsa case: a volume measure with no density entry. The parser now
    // returns no price rather than the ~236x undercount it used to.
    await addAndSettle({ totalPriceUSACents: undefined, name: 'salsa' })
    await waitFor(() => expect(rowPriceText()).toContain('add price'))
    expect(rowPriceText()).not.toContain('$')
    expect(document.querySelector('.ingr-price')?.getAttribute('title')).toMatch(
      /per-serving cost/i
    )
  })

  it('never renders $0.00 for a row whose price is null', async () => {
    // Number(null) is 0, so a naive coercion would show a confident "$0.00"
    // for a row that has no price at all.
    await addAndSettle({ totalPriceUSACents: null, name: 'salsa' })
    await waitFor(() => expect(rowPriceText()).toContain('add price'))
    expect(rowPriceText()).not.toContain('$0.00')
  })

  // Parser 2.2.0 prices water and cook's-discretion amounts at a real 0
  // (`basis: 'free'`) instead of declining. A 0 that means "free" and a missing
  // price have been confused at this boundary before, so both the row and the
  // footer are pinned.
  it('renders a free ingredient as a plain $0.00, with no estimate marker', async () => {
    await addAndSettle({
      totalPriceUSACents: 0,
      priceBasis: 'free',
      priceConfidence: 'high',
      name: 'water',
    })
    await waitFor(() => expect(rowPriceText()).toContain('$0.00'))
    expect(rowPriceText()).not.toContain('add price')
    expect(document.querySelector('.ingr-price.estimate')).toBeNull()
    expect(document.querySelector('.ingr-price.none')).toBeNull()
    expect(document.querySelector('.est')).toBeNull()
  })

  it('explains the zero, in the tooltip and to a screen reader', async () => {
    // $0.00 with nothing behind it reads as a bug. `title` alone isn't enough:
    // it's announced inconsistently, the same reason the est badge carries its
    // sentence in .sr-only.
    await addAndSettle({
      totalPriceUSACents: 0,
      priceBasis: 'free',
      priceConfidence: 'high',
      name: 'water',
    })
    await waitFor(() => expect(rowPriceText()).toContain('$0.00'))
    expect(document.querySelector('.ingr-price')?.getAttribute('title')).toMatch(
      /free/i
    )
    expect(document.querySelector('.ingr-price .sr-only')?.textContent).toMatch(
      /free/i
    )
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

  it('leaves the subtotal unmarked when every row is priced', async () => {
    await addAndSettle({ totalPriceUSACents: 300 })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    const subtotal = document.querySelector('.ingredients-subtotal')
    expect(subtotal?.textContent).toContain('$3.00')
    expect(subtotal?.textContent).not.toContain('partial')
  })

  it('leaves rows enriched before provenance existed rendering plainly', async () => {
    // Historical recipes carry a price and no basis/confidence. They must not
    // all sprout estimate markers on the strength of a missing field.
    await addAndSettle({ totalPriceUSACents: 300 })
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(document.querySelector('.ingr-price.estimate')).toBeNull()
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

  it('reopens an author price with its value, and clearing it removes the price', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.type(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' }), '0.4{enter}')
    await user.click(
      await screen.findByRole('button', { name: /\$0\.40 for 2 cups flour, a price you entered/ })
    )
    const input = screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' })
    expect(input).toHaveValue('0.40')
    await user.clear(input)
    await user.type(input, '{enter}')
    await waitFor(() => expect(rowPriceText()).toBe('add price'))
  })

  it('saves on blur, like the row text editor', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.type(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' }), '2')
    await user.click(document.body)
    await waitFor(() => expect(rowPriceText()).toBe('$2.00'))
  })

  it('Escape closes the field without saving', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.type(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' }), '3{escape}')
    await waitFor(() => expect(rowPriceText()).toBe('add price'))
  })

  it('keeps the field open and says why when the price is not a number', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.type(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' }), 'abc{enter}')
    expect(mockToastError).toHaveBeenCalledWith('Enter a price from $0 to $500, like 1.25.')
    expect(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' })).toBeInTheDocument()
  })

  it('closes without saving when the field loses focus holding text that is not a price', async () => {
    const { user, button } = await addUnpriced()
    await user.click(button)
    await user.type(screen.getByRole('textbox', { name: 'Price in dollars for 2 cups flour' }), 'abc')
    await user.tab()
    await waitFor(() => expect(rowPriceText()).toBe('add price'))
    expect(mockToastError).toHaveBeenCalledWith(
      "That price wasn't saved. Enter a price from $0 to $500, like 1.25."
    )
    expect(screen.queryByRole('textbox', { name: 'Price in dollars for 2 cups flour' })).toBeNull()
  })

  it('offers no price button on a row the parser priced', async () => {
    const user = userEvent.setup()
    mockGetIngredientData.mockResolvedValue(priced({ totalPriceUSACents: 300 }))
    render(<Wrapper />)
    await addIngredient(user, '2 cups flour')
    await waitFor(() => expect(rowPriceText()).toContain('$3.00'))
    expect(screen.queryByRole('button', { name: /price/i })).toBeNull()
  })
})

describe('parseAuthorPrice', () => {
  it('reads dollars into whole cents', () => {
    expect(parseAuthorPrice('1.25')).toBe(125)
    expect(parseAuthorPrice('$1.25')).toBe(125)
    expect(parseAuthorPrice(' .4 ')).toBe(40)
    expect(parseAuthorPrice('3')).toBe(300)
    expect(parseAuthorPrice('3.')).toBe(300)
    expect(parseAuthorPrice('0')).toBe(0)
    expect(parseAuthorPrice('1.256')).toBe(126)
    expect(parseAuthorPrice('500')).toBe(50_000)
  })

  it('rejects anything the server would', () => {
    expect(parseAuthorPrice('500.01')).toBeNull()
    expect(parseAuthorPrice('-1')).toBeNull()
    expect(parseAuthorPrice('abc')).toBeNull()
    expect(parseAuthorPrice('1,25')).toBeNull()
    expect(parseAuthorPrice('')).toBeNull()
  })
})
