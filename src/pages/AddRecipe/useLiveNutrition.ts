import { useMemo } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { IngredientsType } from 'types'
import RecipeAPI from 'src/api/recipes'
import { useDebounce } from 'src/hooks/useDebounce'
import { useAuth } from 'src/context/AuthContext'
import { safeNutrientMap } from 'src/util/nutrition'

// The server allows 30 lookups a minute, and publishing needs one of them, so
// wait this long after the last change to the ingredients.
const WAIT_MS = 2500

export type LiveNutrition = {
  // Per serving, or null while there's nothing to show.
  facts: { calories: number; protein: number; carbs: number; fat: number } | null
  // How many of the ingredients the facts count.
  counted: number
  lines: number
}

// Nutrition facts for the ingredients on screen, worked out by our own server.
// Publishing looks them up again, so a failure here only leaves the panel empty.
export const useLiveNutrition = (
  ingredients: IngredientsType[],
  servings: number
): LiveNutrition => {
  const isSignedIn = !!useAuth()?.user?.uid
  const lines = useMemo(
    () => JSON.stringify(RecipeAPI.buildNutritionIngredients(ingredients)),
    [ingredients]
  )
  const settledLines = useDebounce(lines, WAIT_MS)
  const hasLines = lines !== '[]'
  const { data } = useQuery({
    queryKey: ['live-nutrition', settledLines],
    queryFn: async () => {
      const { nutritionData, problem } = await RecipeAPI.getRecipeNutrition(ingredients)
      if (problem) throw new Error('Nutrition lookup failed')
      return nutritionData
    },
    // Only once they match: the lookup sends the ingredients as they are now, and
    // its answer is kept under the settled ones.
    enabled: isSignedIn && settledLines !== '[]' && settledLines === lines,
    staleTime: Infinity,
    retry: false,
    // Keeps the old numbers up while the new ones load.
    placeholderData: keepPreviousData,
  })

  if (!data || !hasLines || !(servings > 0)) return { facts: null, counted: 0, lines: 0 }
  const nutrients = safeNutrientMap(data.totalNutrients)
  const grams = (key: string) => (nutrients[key]?.quantity ?? 0) / servings
  return {
    facts: {
      calories: data.calories / servings,
      protein: grams('PROCNT'),
      carbs: grams('CHOCDF'),
      fat: grams('FAT'),
    },
    counted: data.counted ?? 0,
    lines: data.lines ?? 0,
  }
}
