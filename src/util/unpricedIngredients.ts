import { IngredientsType } from 'types'
import { ingredientPriceCents } from 'src/util/ingredientPrice'

// A parsed row that adds nothing to the per-serving price: the parser declined
// to price its measure, or the lookup failed outright. Label rows aren't
// ingredients and never count. A free row is priced, at 0.
export const isUnpricedIngredient = (ingr: IngredientsType): boolean =>
  'parsedIngredient' in ingr && ingredientPriceCents(ingr) === null

// What to call an unpriced row when listing it back to the author: the line
// they typed, which they'll recognise, rather than the parser's extracted name.
export const unpricedIngredientLines = (
  ingredients: IngredientsType[]
): string[] =>
  ingredients.flatMap(ingr =>
    isUnpricedIngredient(ingr) && 'parsedIngredient' in ingr
      ? [ingr.parsedIngredient.originalIngredientString]
      : []
  )
