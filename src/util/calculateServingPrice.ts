import { IngredientsType } from 'types'
import { ingredientPriceCents } from 'src/util/ingredientPrice'

// Each ingredient's `totalPriceUSACents` is the cost (in cents) of the full
// quantity used in the recipe, so summing them across all ingredients gives the
// total grocery cost. The per-serving price is simply that total divided by the
// number of servings. Result is returned in whole cents — callers render it as a
// dollar string via `formatPrice` / `.toFixed(2)`.
export const calculateServingPrice = (
  ingredientsList: IngredientsType[],
  numServings: number
) => {
  if (numServings <= 0) return 0

  const totalRecipeCents = ingredientsList.reduce(
    (sum, ingr) => sum + (ingredientPriceCents(ingr) ?? 0),
    0
  )

  return Math.round(totalRecipeCents / numServings)
}
