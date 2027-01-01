// Shared per-serving nutrition primitives, used by both the on-screen
// NutritionData card and the print layout (PrintableRecipe). Each component
// owns its own labels/markup; only the number math and missing-key safety live
// here so they can't drift apart.

export const getQuantity = (
  num: number | undefined,
  servings: number
): number | null => {
  // Only treat genuinely-missing data as null; a real 0 (fat-free, sugar-free,
  // etc.) is a valid value and must render as "0", not be hidden.
  if (num == null || !servings) {
    return null
  }
  return Math.round(num / servings)
}

// The FDA's Daily Values for adults, in the units recipes store. Sugars have none.
const DAILY_VALUES: Record<string, number> = {
  PROCNT: 50,
  FAT: 78,
  CHOCDF: 275,
  FIBTG: 28,
  FASAT: 20,
  CHOLE: 300,
  NA: 2300,
}

/** A nutrient's share of the Daily Value in one serving, as a whole percent. */
export const percentDailyValue = (
  key: string,
  total: number | undefined,
  servings: number
): number | null => {
  const daily = DAILY_VALUES[key]
  if (total == null || !servings || !daily) return null
  return Math.round((total / servings / daily) * 100)
}

// Some stored recipes have an incomplete `nutritionData` (a missing
// `totalNutrients` map, or individual nutrient keys absent — sometimes only a
// calorie count exists). Wrap the map so any missing key yields
// `{ quantity: undefined }` instead of throwing when a row reads `.quantity`.
const emptyNutrient = { quantity: undefined as unknown as number }
export const safeNutrientMap = (
  map: Record<string, { quantity: number }> | undefined | null
): Record<string, { quantity: number }> =>
  new Proxy(map ?? {}, {
    get: (target, key: string) => target[key] ?? emptyNutrient,
  })

/** Whether the facts leave out some of the recipe's ingredients. */
export const isPartial = ({ lines, counted }: { lines?: number; counted?: number }): boolean =>
  lines != null && counted != null && counted < lines

/** The credit under the facts, or null for facts saved before the move to USDA. */
export const nutritionSource = (data: {
  source?: string
  lines?: number
  counted?: number
}): string | null => {
  if (data.source !== 'USDA') return null
  return isPartial(data)
    ? `From USDA food data, based on ${data.counted} of ${data.lines} ingredients`
    : 'From USDA food data'
}
