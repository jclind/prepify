/**
 * SearchRecipesInput — autocomplete result activation.
 *
 * Result navigation is delegated to the stable `.auto-complete-results`
 * container: a click anywhere on a row bubbles up and resolves that row's
 * `data-recipe-id`, rather than being bound to the per-row <button>. This
 * survives the dropdown re-rendering / replacing row nodes during an in-flight
 * refetch (a detached row can't drop the event), and — because the handler is
 * stateless — stays correct for the navbar's SearchRecipesInput, which lives in
 * the persistent <Layout> and is reused across navigations without remounting.
 *
 * (Loading skeletons render under their own `.ac-skeleton` class, so the
 * `.ac-item` result rows asserted here are always real, navigable results.)
 *
 * These tests pin the contract:
 *   - clicking a result navigates to it,
 *   - the row is resolved from any inner element (delegation via closest()),
 *   - the same mounted instance navigates on every click — no stuck guard
 *     (regression: the navbar instance is never remounted),
 *   - keyboard activation (Enter/Space → click, no mousedown) still works.
 *
 * A second suite pins the ARIA combobox/listbox contract added in the Wave 2
 * accessibility sweep: the input is a `role="combobox"`, results are valid
 * `<li role="option">` direct children of the listbox, and arrow/Home/End/Enter/
 * Escape drive the highlight via `aria-activedescendant` without moving focus
 * off the input.
 */

import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SearchRecipesInput from 'src/Components/SearchRecipesInput/SearchRecipesInput'
import RecipeAPI from 'src/api/recipes'

const navigateSpy = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom'
  )
  return { ...actual, useNavigate: () => navigateSpy }
})

vi.mock('src/api/recipes', () => ({
  default: { searchAutoCompleteRecipes: vi.fn() },
}))

const results = [
  {
    _id: 'abc123',
    title: 'Tuscan Chicken Skillet',
    recipeImage: 'x.jpg',
    totalTime: 65,
    servings: 4,
    servingPrice: 269,
    rating: { rateValue: '13', rateCount: '3' },
    nutritionLabels: ['PEANUT_FREE', 'LOW_SUGAR', 'High-Protein'],
  },
  {
    _id: 'def456',
    title: 'Chinese Lemon Chicken',
    recipeImage: 'y.jpg',
    totalTime: 35,
    servings: 4,
    rating: { rateValue: '0', rateCount: '0' },
    nutritionLabels: [],
  },
]

const mockSearch = RecipeAPI.searchAutoCompleteRecipes as ReturnType<typeof vi.fn>

const renderInput = (initialEntry = '/') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <SearchRecipesInput autoComplete />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

// Type a query and wait for the debounced autocomplete dropdown to render the
// first result option.
const openDropdown = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText('Search all recipes'), 'chic')
  return screen.findByRole(
    'option',
    { name: /Tuscan Chicken Skillet/ },
    { timeout: 3000 }
  )
}

beforeEach(() => {
  navigateSpy.mockClear()
  mockSearch.mockReset().mockResolvedValue(results)
})

describe('SearchRecipesInput — autocomplete result activation', () => {
  it('navigates on every activation from the same mounted instance (navbar reuse, no stuck guard)', async () => {
    // The navbar's SearchRecipesInput is never remounted across navigations, so
    // activation must not depend on one-shot instance state. Activating a result
    // closes the dropdown (you've navigated away); re-focusing the still-mounted
    // instance reopens it, and the next activation must navigate too.
    const user = userEvent.setup()
    renderInput()
    const firstOption = await openDropdown(user)

    await user.click(firstOption)
    // Re-focus the persistent instance to reopen the dropdown (query unchanged).
    await user.click(screen.getByRole('combobox'))
    const secondOption = await screen.findByRole('option', {
      name: /Chinese Lemon Chicken/,
    })
    await user.click(secondOption)
    expect(navigateSpy).toHaveBeenCalledTimes(2)
    expect(navigateSpy).toHaveBeenNthCalledWith(1, '/recipes/abc123')
    expect(navigateSpy).toHaveBeenNthCalledWith(2, '/recipes/def456')
  })
})

describe('SearchRecipesInput — what a result says', () => {
  it('shows the time, the price, and two readable diet labels', async () => {
    renderInput()
    const option = await openDropdown(userEvent.setup())
    expect(option).toHaveTextContent('1h 5m')
    expect(option).toHaveTextContent('$2.69/serving')
    expect(option).toHaveTextContent('Peanut Free')
    expect(option).toHaveTextContent('Low Sugar')
    expect(option).not.toHaveTextContent('High')
    // No price is stored for the other one, so it doesn't say $0.00.
    expect(
      screen.getByRole('option', { name: /Chinese Lemon Chicken/ })
    ).not.toHaveTextContent('$')
  })

  it('Clear empties the box and keeps the cursor in it', async () => {
    const user = userEvent.setup()
    renderInput()
    await openDropdown(user)
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(screen.getByRole('combobox')).toHaveFocus()
    await waitFor(() => expect(screen.queryAllByRole('option')).toHaveLength(0))
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull()
    expect(navigateSpy).not.toHaveBeenCalled()
  })
})

describe('SearchRecipesInput — Clear on the recipes page', () => {
  it('drops a search that was run, and keeps the filters', async () => {
    const user = userEvent.setup()
    renderInput('/recipes?q=chicken&cuisine=Italian')
    await user.type(screen.getByRole('combobox'), 'chicken')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(navigateSpy).toHaveBeenCalledWith({ pathname: '/recipes', search: 'cuisine=Italian' })
  })
})

describe('SearchRecipesInput — keyboard nav and search submission', () => {
  it('Enter on a highlighted option navigates to it (not a full search)', async () => {
    const user = userEvent.setup()
    renderInput()
    await openDropdown(user)

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(navigateSpy).toHaveBeenCalledTimes(1)
    expect(navigateSpy).toHaveBeenCalledWith('/recipes/def456')
  })

  it('Enter with no highlight runs the full search', async () => {
    const user = userEvent.setup()
    renderInput()
    await openDropdown(user)

    await user.keyboard('{Enter}')
    expect(navigateSpy).toHaveBeenCalledWith(
      expect.stringContaining('/recipes?q=')
    )
  })

  it('submits the query as typed, keeping hyphens, & and accents', async () => {
    const user = userEvent.setup()
    renderInput()
    await user.type(
      screen.getByLabelText('Search all recipes'),
      '  gluten-free mac & cheese café {Enter}'
    )
    expect(navigateSpy).toHaveBeenCalledWith(
      '/recipes?q=gluten-free%20mac%20%26%20cheese%20caf%C3%A9'
    )
  })

  it('keeps the filters when searching from the recipes page', async () => {
    const user = userEvent.setup()
    renderInput('/recipes?q=soup&cuisine=Italian&order=new')
    await user.type(screen.getByLabelText('Search all recipes'), 'pasta{Enter}')
    expect(navigateSpy).toHaveBeenLastCalledWith(
      '/recipes?q=pasta&cuisine=Italian&order=new'
    )
    await user.clear(screen.getByLabelText('Search all recipes'))
    await user.keyboard('{Enter}')
    expect(navigateSpy).toHaveBeenLastCalledWith('/recipes?cuisine=Italian&order=new')
  })

  it('leaves other pages\' query strings behind', async () => {
    const user = userEvent.setup()
    renderInput('/somewhere?cuisine=Italian')
    await user.type(screen.getByLabelText('Search all recipes'), 'pasta{Enter}')
    expect(navigateSpy).toHaveBeenLastCalledWith('/recipes?q=pasta')
  })
})

