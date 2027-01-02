import { MutableRefObject, useCallback, useEffect, useRef } from 'react'
import { toast } from 'react-hot-toast'
import { IngredientsType } from 'types'
import RecipeAPI, {
  INGREDIENT_DAILY_LIMIT_CODE,
  INGREDIENT_RATE_LIMIT_CODE,
} from 'src/api/recipes'
import { carryAuthorPrice } from 'src/util/authorPrice'
import {
  IngredientEnrichTimeoutError,
  IngredientStatus,
  withTimeout,
} from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'

// How many lookups run at once. A pasted list can hold 50 lines, and each
// lookup's time limit starts when it's sent, so they can't all be sent together
// and then wait on each other.
const LOOKUPS_AT_ONCE = 6

const TIMEOUT_TOAST = 'ingredient-timeout'
const FAILED_TOAST = 'ingredient-failed'

// Fills in the price and picture of ingredient rows already in the list.
export const useIngredientLookups = (
  ingredientsRef: MutableRefObject<IngredientsType[]>,
  setIngredients: React.Dispatch<React.SetStateAction<IngredientsType[]>>,
  setItemStatus: (id: string, status: IngredientStatus | null) => void
) => {
  // Each row's newest lookup. The user can edit or remove a row while its lookup
  // is in flight, and only the newest lookup for a row that's still there may
  // write to it. A late one must not overwrite the edit, bring back a removed
  // row's status, or toast about either.
  const newestRef = useRef(new Map<string, number>())
  const waitingRef = useRef<{ run: () => Promise<void>; giveUp: () => void }[]>([])
  const runningRef = useRef(0)

  // Each lookup counts against the account's daily limit, so leaving the page
  // drops the ones still waiting, and nothing comes back to show a toast.
  const leftRef = useRef(false)
  useEffect(() => {
    // Strict Mode unmounts and remounts once in dev.
    leftRef.current = false
    return () => {
      leftRef.current = true
      waitingRef.current = []
    }
  }, [])

  const runNext = useCallback(() => {
    while (runningRef.current < LOOKUPS_AT_ONCE && waitingRef.current.length) {
      const job = waitingRef.current.shift()!
      runningRef.current++
      void job.run().finally(() => {
        runningRef.current--
        runNext()
      })
    }
  }, [])

  return useCallback(
    (id: string, line: string) => {
      const lookup = (newestRef.current.get(id) ?? 0) + 1
      newestRef.current.set(id, lookup)
      const isCurrent = () =>
        !leftRef.current &&
        newestRef.current.get(id) === lookup &&
        ingredientsRef.current.some(ingr => ingr.id === id)
      setItemStatus(id, 'loading')

      const giveUp = () => {
        if (isCurrent()) setItemStatus(id, 'error')
      }
      const run = async () => {
        if (!isCurrent()) return
        try {
          const looked = await withTimeout(RecipeAPI.getIngredientData(line))
          if (!isCurrent()) return
          // A price typed on this row stays, scaled if the amount changed.
          setIngredients(prev =>
            prev.map(ingr =>
              ingr.id === id ? { ...carryAuthorPrice(ingr, looked), id } : ingr
            )
          )
          const settled = carryAuthorPrice(
            ingredientsRef.current.find(ingr => ingr.id === id),
            looked
          )
          // getIngredientData doesn't throw: a miss comes back with an `error`
          // and no data, and the row offers another try.
          const error = 'error' in settled ? settled.error : undefined
          setItemStatus(id, error ? 'error' : null)
          // One toast each, however many rows of a pasted list hit it.
          if (error?.code === INGREDIENT_RATE_LIMIT_CODE) {
            toast.error(
              'Too many price lookups at once. Wait a moment, then retry the rows without a price.',
              { id: INGREDIENT_RATE_LIMIT_CODE }
            )
          } else if (error?.code === INGREDIENT_DAILY_LIMIT_CODE) {
            toast.error(error.message, { id: INGREDIENT_DAILY_LIMIT_CODE })
          }
        } catch (err: unknown) {
          if (!isCurrent()) return
          giveUp()
          if (err instanceof IngredientEnrichTimeoutError) {
            // The server isn't answering. Don't make every waiting row find that
            // out for itself, 12 seconds at a time.
            waitingRef.current.splice(0).forEach(job => job.giveUp())
            toast.error(
              "Prices are taking too long to look up. Your ingredients are kept, and you can retry or add a price.",
              { id: TIMEOUT_TOAST }
            )
          } else {
            toast.error("Couldn't look up a price. The ingredient is kept.", {
              id: FAILED_TOAST,
            })
          }
        }
      }
      waitingRef.current.push({ run, giveUp })
      runNext()
    },
    [ingredientsRef, runNext, setIngredients, setItemStatus]
  )
}
