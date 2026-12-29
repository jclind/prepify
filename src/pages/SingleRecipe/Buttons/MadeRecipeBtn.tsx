import React, { FC, useState } from 'react'
import toast from 'react-hot-toast'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { spinnerColor } from 'src/util/loadingStyles'
import { CheckIcon } from 'src/Components/icons'
import { useUid } from 'src/hooks/useUid'
import RecipeAPI from 'src/api/recipes'
import { toastSaveError } from 'src/api/http-common'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type MadeRecipeBtnProps = {
  recipeId: string
}

// The server models "made" as binary set membership — `madeRecipes` is a
// `$addToSet` and the global `numTimesMade` only increments on a user's first
// mark, so re-marking is intentionally idempotent (server/routes/recipes.js).
// `GET /checkMadeRecipe` returns `{ made }`; there's no per-user re-make log.
type MadeRecipeData = { made: boolean }

const MadeRecipeBtn: FC<MadeRecipeBtnProps> = ({ recipeId }) => {
  const uid = useUid()
  const queryClient = useQueryClient()
  const [loading, setLoading] = useState(false)

  const { data } = useQuery({
    queryKey: ['madeRecipe', recipeId],
    queryFn: () => RecipeAPI.checkMadeRecipe(recipeId) as Promise<MadeRecipeData>,
    enabled: !!(uid && recipeId),
  })

  const made = data?.made ?? false

  const handleMadeRecipe = () => {
    if (made || loading) return
    setLoading(true)
    RecipeAPI.madeRecipe(recipeId)
      .then(() => {
        queryClient.setQueryData<MadeRecipeData>(['madeRecipe', recipeId], {
          made: true,
        })
        setLoading(false)
        toast.success('Recipe marked as made, share your feedback below.', {
          duration: 3000,
        })
      })
      .catch(err => {
        toastSaveError(err, 'Could not mark the recipe as made. Please try again.')
        setLoading(false)
      })
  }

  // Nothing at all when signed out. The row is a flex item in the page body, so an
  // empty one would leave a double gap between the cards around it.
  if (!uid) return null

  return (
    <div className='made-row'>
      <div className='made-this-recipe'>
        <div className='content'>
          <button
            className={`made-recipe btn${made ? ' is-made' : ''}`}
            onClick={handleMadeRecipe}
            disabled={loading || made}
          >
            {/* Both labels share one grid cell and the spinner sits on top, so
                the button is the same size in every state. */}
            <span className='made-recipe__label'>
              <span
                style={{ visibility: made ? 'hidden' : 'visible' }}
                aria-hidden={made}
              >
                Made It
              </span>
              <span
                style={{ visibility: made ? 'visible' : 'hidden' }}
                aria-hidden={!made}
              >
                <CheckIcon aria-hidden='true' /> Made it
              </span>
            </span>
            {loading && (
              <span className='btn-overlay'>
                <TailSpin
                  height='24'
                  width='24'
                  color={spinnerColor}
                  ariaLabel='loading'
                />
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

export default MadeRecipeBtn
