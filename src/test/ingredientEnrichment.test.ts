import { afterEach, expect, it, vi } from 'vitest'
import {
  IngredientEnrichTimeoutError,
  withTimeout,
} from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'

afterEach(() => vi.useRealTimers())

// The ingredient row tests mock withTimeout, so this is the only check that a
// stalled price lookup ever gives up and lets the recipe publish.
it('withTimeout rejects when the lookup never settles', async () => {
  vi.useFakeTimers()
  const result = expect(
    withTimeout(new Promise<string>(() => {}), 5000)
  ).rejects.toBeInstanceOf(IngredientEnrichTimeoutError)
  await vi.advanceTimersByTimeAsync(5000)
  await result
})
