import { IngredientData, IngredientsType } from 'types'

// The one answer to "does this have a price, and what is it": a finite number of
// cents, 0 or more, or null for no price. The same rule as the server's
// (server/util/ingredientPrice.js), which refuses to save anything else.
//
// Checked on the type, never with Number() or truthiness. Number(null) is 0,
// which would call a row with no price free, and since parser 2.2.0 a free
// ingredient (water, "salt and pepper to taste") has a real price of 0.
export const priceCents = (
  data: IngredientData | null | undefined
): number | null => {
  const cents: unknown = data?.totalPriceUSACents
  return typeof cents === 'number' && Number.isFinite(cents) && cents >= 0
    ? cents
    : null
}

// The same for a row in an ingredient list. A label row has no price.
export const ingredientPriceCents = (ingr: IngredientsType): number | null =>
  'parsedIngredient' in ingr ? priceCents(ingr.ingredientData) : null
