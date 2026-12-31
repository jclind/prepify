import React, { FC } from 'react'
import { StarFilledIcon } from 'src/Components/icons'
import { formatRating } from 'src/util/formatRating'
import { RatingAggregate } from 'types'
import './RecipeRating.scss'

/**
 * A recipe's rating on a card or in a list: one star, the average, and how many
 * people rated it. Nothing when nobody has. The recipe page is where that's said.
 */
const RecipeRating: FC<{ rating?: RatingAggregate | null }> = ({ rating }) => {
  // The API sends both as strings on older recipes.
  const count = Number(rating?.rateCount) || 0
  if (!count) return null
  return (
    <span className='recipe-rating'>
      <StarFilledIcon className='recipe-rating__star' />
      <span className='recipe-rating__value'>
        {formatRating(Number(rating?.rateValue), count)}
      </span>
      <span className='recipe-rating__count'>({count})</span>
    </span>
  )
}

export default RecipeRating
