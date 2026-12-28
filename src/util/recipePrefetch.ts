import { useCallback, useContext, useEffect, useRef } from 'react'
import { QueryClientContext, type QueryClient } from '@tanstack/react-query'
import RecipeAPI from 'src/api/recipes'
import { savesData } from 'src/util/whenIdle'
import type { RecipeCardType, RecipeType } from 'types'

// Opening a recipe starts from what the link that led there already knows, its
// card, and from the whole recipe if the pointer rested on the link first.

/** What a link to a recipe already shows. Lists differ in what they carry. */
export type RecipePreview = Pick<RecipeCardType, '_id' | 'title' | 'recipeImage' | 'totalTime'> &
  Partial<Pick<RecipeCardType, 'cuisine' | 'mealTypes' | 'servingPrice' | 'rating'>>

const previewKey = (id: string) => ['recipe-preview', id]
// Not the page's own ['recipe', id]: that request counts a view, so it always has
// to run, and one already in flight under the same key would stand in for it.
const prefetchKey = (id: string) => ['recipe-prefetch', id]

export const getRecipePreview = (client: QueryClient, id = '') =>
  client.getQueryData<RecipePreview>(previewKey(id))
export const getPrefetchedRecipe = (client: QueryClient, id = '') =>
  client.getQueryData<RecipeType>(prefetchKey(id))

/** For a recipe that's gone, so a Back to it doesn't show the copy. */
export const forgetRecipe = (client: QueryClient, id: string): void => {
  for (const queryKey of [['recipe', id], previewKey(id), prefetchKey(id)])
    client.removeQueries({ queryKey })
}

// A pointer crossing the grid on its way elsewhere, or a scroll starting on a
// card, is gone by then.
const REST_MS = 65

/** Remembers the card at once, and gets the recipe unless cancelled in time. */
export const usePrefetchRecipe = () => {
  // Read through the context, not useQueryClient(), which throws where no
  // provider is mounted (some tests).
  const client = useContext(QueryClientContext)
  return useCallback(
    (recipe: RecipePreview): (() => void) => {
      if (!client) return () => {}
      const id = recipe._id
      client.setQueryData(previewKey(id), recipe)
      if (savesData()) return () => {}
      const timer = setTimeout(() => {
        void client.prefetchQuery({
          queryKey: prefetchKey(id),
          queryFn: () => RecipeAPI.prefetchRecipe(id),
          staleTime: 60_000,
          retry: false,
        })
      }, REST_MS)
      return () => clearTimeout(timer)
    },
    [client]
  )
}

/** Props for a <Link> to a recipe. */
export const useRecipeLink = (recipe: RecipePreview | null) => {
  const prefetch = usePrefetchRecipe()
  const cancel = useRef<(() => void) | undefined>(undefined)
  const stop = () => cancel.current?.()
  useEffect(() => stop, [])
  const start = () => {
    stop()
    if (recipe) cancel.current = prefetch(recipe)
  }
  return { onPointerEnter: start, onFocus: start, onPointerLeave: stop, onBlur: stop }
}
