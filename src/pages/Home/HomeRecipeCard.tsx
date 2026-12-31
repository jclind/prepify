import { ClockIcon } from 'src/Components/icons'
import React, { FC, useState } from 'react'
import { Link } from 'react-router-dom'
import Skeleton from 'react-loading-skeleton'
import 'react-loading-skeleton/dist/skeleton.css'
import { useRecipeImageSrcSet } from 'src/hooks/useRecipeImageSrcSet'
import { CARD_IMAGE_MAX_WIDTH, HOME_CARD_IMAGE_SIZES } from 'src/util/recipeImageVariants'
import { useRecipeLink } from 'src/util/recipePrefetch'
import { RecipeCardType } from 'types'
import RecipeRating from 'src/Components/RecipeRating/RecipeRating'
import { capitalize } from 'src/util/capitalize'
import { formatDuration } from 'src/util/formatDuration'
import { formatPrice } from 'src/util/formatPrice'
import { skeletonBase as skeletonColor } from 'src/util/loadingStyles'

// Shared recipe card for the Home rows (Trending, For You). A lightweight
// thumbnail+meta link — intentionally simpler than the full RecipeCard (no save
// control) to keep the rows fast and uncluttered.
export const HomeRecipeCard: FC<{ recipe: RecipeCardType }> = ({ recipe }) => {
  // Hold a skeleton over the thumb until the image decodes (onLoad), then fade it
  // in — otherwise the image paints in top-down over an empty box on a slow load.
  const [imgLoaded, setImgLoaded] = useState(false)
  const { srcSet, onVariantError } = useRecipeImageSrcSet(
    recipe.recipeImage,
    CARD_IMAGE_MAX_WIDTH
  )
  const link = useRecipeLink(recipe)
  return (
    <Link to={`/recipes/${recipe._id}`} className='home-recipe-card' {...link}>
      <div className='thumb'>
        <img
          src={recipe.recipeImage}
          srcSet={srcSet}
          sizes={srcSet && HOME_CARD_IMAGE_SIZES}
          alt={recipe.title}
          loading='lazy'
          decoding='async'
          // A cached image can decode before React attaches onLoad (the event
          // then never fires and the skeleton sticks). Re-check `complete` on
          // each commit to catch that and recover a missed onLoad.
          ref={node => {
            if (node?.complete && node.naturalWidth > 0 && !imgLoaded) {
              setImgLoaded(true)
            }
          }}
          className={imgLoaded ? 'is-loaded' : ''}
          onLoad={() => setImgLoaded(true)}
          onError={onVariantError}
        />
        {!imgLoaded && <Skeleton baseColor={skeletonColor} />}
        {recipe.servingPrice != null && recipe.servingPrice > 0 && (
          <span className='price-chip'>{formatPrice(recipe.servingPrice)}/serving</span>
        )}
      </div>
      <div className='body'>
        <h3>{capitalize(recipe.title)}</h3>
        <div className='meta'>
          <span><ClockIcon /> {formatDuration(recipe.totalTime)}</span>
          <RecipeRating rating={recipe.rating} />
          {recipe.cuisine && <span className='cuisine'>{recipe.cuisine}</span>}
        </div>
      </div>
    </Link>
  )
}

export const HomeRecipeCardSkeleton: FC = () => (
  <div className='home-recipe-card'>
    <div className='thumb'>
      <Skeleton baseColor={skeletonColor} />
    </div>
    <div className='body'>
      <h3><Skeleton baseColor={skeletonColor} count={2} /></h3>
      <div className='meta'><Skeleton inline baseColor={skeletonColor} width={140} /></div>
    </div>
  </div>
)
