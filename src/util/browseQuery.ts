import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query'
import RecipeAPI from 'src/api/recipes'
import { browseFilters, browseParams } from 'src/api/recipeReads'

/** The recipe list for a set of filters, a page at a time. */
export const browseQuery = (filters: ReturnType<typeof browseFilters>) => {
  const { sort, diets, cuisine, query, meals, priceUnder, maxTime } = filters
  return infiniteQueryOptions({
    queryKey: ['recipes', { sort, diets, cuisine, search: query, meals, priceUnder, maxTime }],
    queryFn: ({ pageParam }) => RecipeAPI.getAllRecipes(browseParams(filters, pageParam)),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const totalFetched = allPages.reduce(
        (sum, p) => sum + p.recipeList.length,
        0
      )
      // Next page index = pages fetched so far (0-indexed). The server
      // response has no `page` field, so deriving it from `allPages.length`
      // is robust; `lastPage.page + 1` would be NaN and the API would skip(0),
      // re-serving page 0 as duplicates.
      return totalFetched < lastPage.total_results
        ? allPages.length
        : undefined
    },
    retry: false,
  })
}

// Which filter values actually exist in the catalog, so we don't offer a
// cuisine with zero recipes.
export const facetsQuery = queryOptions({
  queryKey: ['recipe-facets'],
  queryFn: () => RecipeAPI.getRecipeFacets(),
  staleTime: 10 * 60 * 1000,
})

/** Gets the unfiltered list ahead of a visit to it. */
export const prefetchBrowse = (client: QueryClient): void => {
  void client.prefetchInfiniteQuery({ ...browseQuery(browseFilters('')), staleTime: 60_000 })
  void client.prefetchQuery(facetsQuery)
}
