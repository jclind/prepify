// The addresses of the recipe reads that fill the pages people land on, in one
// place so src/early.ts can ask for exactly what the app is about to. That script
// is inlined in index.html, so keep this file small: no axios, no React.

export type GetAllRecipesParams = {
  page?: number
  order?: string
  /** OR-based tag match (mealTypes ∪ nutritionLabels) — used by Home. */
  tags?: string[]
  cuisine?: string
  recipesPerPage?: number
  query?: string
  /** Any of the selected meal types. */
  mealTypes?: string[]
  /** Conjunctive (AND) diet filter — recipe must carry every label. */
  diets?: string[]
  /** What a serving must cost less than, in cents. */
  priceUnder?: number | null
  /** Most minutes it may take. */
  maxTime?: number | null
}

export const recipesPath = ({
  page = 0,
  order = 'new',
  // `tags` is OR-based (used by the Home meal lookup). `diets` is the
  // conjunctive (AND) dietary filter; `mealTypes` matches any selected meal.
  tags = [],
  cuisine = '',
  recipesPerPage = 5,
  query = '',
  mealTypes = [],
  diets = [],
  priceUnder,
  maxTime,
}: GetAllRecipesParams = {}): string => {
  // Build via URLSearchParams so every value is encoded — search terms and
  // multi-word cuisines (e.g. "Middle Eastern") would otherwise corrupt the
  // query string.
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    recipesPerPage: String(recipesPerPage),
    order,
    cuisine,
  })
  if (tags.length > 0) params.set('tags', tags.join(','))
  if (mealTypes.length > 0) params.set('mealTypes', mealTypes.join(','))
  if (diets.length > 0) params.set('diets', diets.join(','))
  if (priceUnder) params.set('priceUnder', String(priceUnder))
  if (maxTime) params.set('maxTime', String(maxTime))
  return `api/recipes?${params.toString()}`
}

export const trendingPath = (limit = 4): string => `api/getTrendingRecipes?limit=${limit}`
export const recipePath = (id: string): string => `api/getRecipe?id=${id}`
export const FACETS_PATH = 'api/recipes/facets'

// Home's "Browse by meal" columns.
export const HOME_MEALS = ['Breakfast', 'Lunch', 'Dinner'] as const
export const HOME_MEAL_ROWS = 4
export const homeMealParams = (meal: string): GetAllRecipesParams => ({
  order: 'trending',
  tags: [meal],
  // Extra, so duplicates across the columns can be dropped and each still fills.
  recipesPerPage: HOME_MEAL_ROWS * 3,
})

// Fills the last row of the recipe grid at every width: 4, 3, 2 or 1 across.
const BROWSE_PAGE_SIZE = 12

/** The search and filters in the recipe list's URL. */
export const browseFilters = (search: string) => {
  const params = new URLSearchParams(search)
  const list = (name: string) => params.get(name)?.split(',').filter(Boolean) ?? []
  const limit = (name: string) => {
    const value = Number(params.get(name))
    return Number.isFinite(value) && value > 0 ? value : null
  }
  return {
    query: params.get('q')?.trim() ?? '',
    sort: params.get('order') || 'popular',
    diets: list('dietTags'),
    cuisine: params.get('cuisine') ?? '',
    meals: list('mealTypes'),
    priceUnder: limit('priceUnder'),
    maxTime: limit('maxTime'),
  }
}

export const browseParams = (
  { query, sort, diets, cuisine, meals, priceUnder, maxTime }: ReturnType<typeof browseFilters>,
  page = 0
): GetAllRecipesParams => ({
  page,
  order: sort,
  cuisine,
  recipesPerPage: BROWSE_PAGE_SIZE,
  query,
  mealTypes: meals,
  diets,
  priceUnder,
  maxTime,
})

// ─── Answers src/early.ts asked for ──────────────────────────────────────────

declare global {
  interface Window {
    /** By path. Each settles to undefined if the request failed. */
    prepifyEarly?: Record<string, Promise<unknown> | undefined>
  }
}

/**
 * The early answer to `path`, once: undefined if there isn't one, or it failed,
 * and the caller should ask itself. Later calls are refetches, which want new data.
 */
export const takeEarly = async <T>(path: string): Promise<T | undefined> => {
  const answer = window.prepifyEarly?.[path]
  if (!answer) return undefined
  delete window.prepifyEarly![path]
  return (await answer) as T | undefined
}
